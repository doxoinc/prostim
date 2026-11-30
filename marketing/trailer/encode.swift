// Frames (JPEG) + music (WAV) → MP4 (H.264 High + AAC) with AVFoundation, so no ffmpeg is needed on a Mac.
// Usage: encode <framesDir> <fps> <audio.wav | -> <out.mp4> [Mbit/s, 16 by default]
import AVFoundation
import Foundation
import ImageIO

let args = CommandLine.arguments
guard args.count >= 5, let fps = Int32(args[2]) else {
  print("usage: encode <framesDir> <fps> <audio.wav|-> <out.mp4>")
  exit(1)
}
let framesDir = URL(fileURLWithPath: args[1])
let audioPath = args[3]
let outURL = URL(fileURLWithPath: args[4])
let megabits = args.count > 5 ? Double(args[5]) ?? 16 : 16
try? FileManager.default.removeItem(at: outURL)

let files = try FileManager.default.contentsOfDirectory(atPath: framesDir.path).filter { $0.hasSuffix(".jpg") }.sorted()
func loadImage(_ name: String) -> CGImage? {
  guard let source = CGImageSourceCreateWithURL(framesDir.appendingPathComponent(name) as CFURL, nil) else { return nil }
  return CGImageSourceCreateImageAtIndex(source, 0, nil)
}
guard let first = files.first, let firstImage = loadImage(first) else { fatalError("no frames in \(framesDir.path)") }
let width = firstImage.width, height = firstImage.height

let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: width,
  AVVideoHeightKey: height,
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: Int(megabits * 1_000_000),
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2,
    AVVideoExpectedSourceFrameRateKey: Int(fps)
  ],
  AVVideoColorPropertiesKey: [
    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
  ]
])
videoInput.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: videoInput, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: width,
  kCVPixelBufferHeightKey as String: height
])
writer.add(videoInput)

var audioInput: AVAssetWriterInput?
var audioOutput: AVAssetReaderTrackOutput?
var audioReader: AVAssetReader?
if audioPath != "-" {
  let asset = AVURLAsset(url: URL(fileURLWithPath: audioPath))
  guard let track = try await asset.loadTracks(withMediaType: .audio).first else { fatalError("no audio track") }
  let reader = try AVAssetReader(asset: asset)
  let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
    AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false,
    AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false
  ])
  reader.add(output)
  let input = AVAssetWriterInput(mediaType: .audio, outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000
  ])
  input.expectsMediaDataInRealTime = false
  writer.add(input)
  audioInput = input
  audioOutput = output
  audioReader = reader
}

writer.startWriting()
writer.startSession(atSourceTime: .zero)
audioReader?.startReading()

let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
let group = DispatchGroup()
let videoEnd = CMTime(value: CMTimeValue(files.count), timescale: fps)

// Both tracks are fed as the writer asks, each on its own queue, so neither waits for the other.
group.enter()
var frame = 0
videoInput.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
  while videoInput.isReadyForMoreMediaData {
    if frame >= files.count {
      videoInput.markAsFinished()
      group.leave()
      return
    }
    autoreleasepool {
      guard let image = loadImage(files[frame]), let pool = adaptor.pixelBufferPool else { return }
      var buffer: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer)
      guard let pixel = buffer else { return }
      CVPixelBufferLockBaseAddress(pixel, [])
      let context = CGContext(data: CVPixelBufferGetBaseAddress(pixel), width: width, height: height, bitsPerComponent: 8,
                              bytesPerRow: CVPixelBufferGetBytesPerRow(pixel), space: colorSpace,
                              bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
      context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
      CVPixelBufferUnlockBaseAddress(pixel, [])
      adaptor.append(pixel, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: fps))
    }
    frame += 1
  }
}

if let input = audioInput, let output = audioOutput {
  group.enter()
  input.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
    while input.isReadyForMoreMediaData {
      guard let sample = output.copyNextSampleBuffer(), CMSampleBufferGetPresentationTimeStamp(sample) < videoEnd else {
        input.markAsFinished()
        group.leave()
        return
      }
      input.append(sample)
    }
  }
}

await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in group.notify(queue: .global()) { continuation.resume() } }
await writer.finishWriting()
guard writer.status == .completed else {
  print("encode failed:", writer.error.map { "\($0)" } ?? "unknown")
  exit(1)
}
print("encoded \(files.count) frames (\(width)×\(height) @ \(fps) fps)\(audioInput == nil ? "" : " with sound") → \(outURL.path)")
