#!/bin/bash
# Turns on dotop cloud computers with a card (the «Видеокарта» kind): finds AWS's NVIDIA image for eu-north-1,
# lets the web server start and delete such machines — only g4dn.xlarge and g6.xlarge, only in the subnets and
# the security group that boxes-setup.sh made (outgoing only: nobody can connect to a machine) — writes
# BOX_GPU_AMI and BOX_GPU_ROOT to SSM and restarts the server. Run after boxes-setup.sh, on the Mac after
#   aws login --region eu-north-1 --profile prostim
#   bash deploy/aws/gpu-setup.sh              # turn on, or take the newest NVIDIA image
#   bash deploy/aws/gpu-setup.sh --quota 8    # the same, and ask AWS to raise the limit of machines with a card
#                                             # to 8 vCPU (two «Видео T4»/«Видео L4» at once)
#   bash deploy/aws/gpu-setup.sh --remove     # turn off; machines with a card that run are deleted
#
# A machine with a card needs the quota «Running On-Demand G and VT instances» (L-DB2E81BA) above 0; a new
# project has 0, and AWS reviews a raise by hand (a day or two). Until then the site shows the cards as «скоро»;
# once it is raised, run this script again so the server learns the new limit.
# Nothing costs money while no such machine runs.
set -euo pipefail
export AWS_PROFILE="${AWS_PROFILE:-prostim}" AWS_REGION=eu-north-1 AWS_DEFAULT_REGION=eu-north-1 AWS_PAGER=""
INSTANCE="${INSTANCE:-i-00bebee882840e850}"   # the web server
SITE=https://d2pkpkgmgzhbfy.cloudfront.net
IMAGE_PARAM=/aws/service/deeplearning/ami/x86_64/base-oss-nvidia-driver-gpu-ubuntu-22.04/latest/ami-id
TYPES='["g4dn.xlarge","g6.xlarge"]'
QUOTA=L-DB2E81BA
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
say() { printf '\n▸ %s\n' "$*"; }

account=$(aws sts get-caller-identity --query Account --output text)
profile_arn=$(aws ec2 describe-instances --instance-ids "$INSTANCE" --query 'Reservations[0].Instances[0].IamInstanceProfile.Arn' --output text)
web_role=$(aws iam get-instance-profile --instance-profile-name "${profile_arn##*/}" --query 'InstanceProfile.Roles[0].RoleName' --output text)
restart() {
  say "Перезапуск сервера"
  local id
  id=$(aws ssm send-command --instance-ids "$INSTANCE" --document-name AWS-RunShellScript \
    --parameters 'commands=["systemctl restart prostim"]' --query Command.CommandId --output text)
  aws ssm wait command-executed --command-id "$id" --instance-id "$INSTANCE" || true
  sleep 3
  curl -fsS "$SITE/healthz" && echo
}

if [ "${1:-}" = "--remove" ]; then
  say "Выключаю компьютеры с видеокартой в проекте $account"
  for name in BOX_GPU_AMI BOX_GPU_ROOT BOX_GPU_VCPU; do
    aws ssm delete-parameter --name "/prostim/env/$name" 2>/dev/null && echo "  удалён /prostim/env/$name" || true
  done
  restart
  running=$(aws ec2 describe-instances --filters Name=tag-key,Values=dotop-box Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)
  [ -n "$running" ] && aws ec2 terminate-instances --instance-ids $running >/dev/null && echo "  удалены машины: $running"
  aws iam delete-role-policy --role-name "$web_role" --policy-name dotop-boxes-gpu 2>/dev/null || true
  say "Готово: видеокарты выключены"
  exit 0
fi

say "Сети облачных компьютеров (из boxes-setup.sh)"
subnets=$(aws ssm get-parameter --name /prostim/env/BOX_SUBNETS --query Parameter.Value --output text 2>/dev/null || true)
group=$(aws ssm get-parameter --name /prostim/env/BOX_SECURITY_GROUP --query Parameter.Value --output text 2>/dev/null || true)
if [ -z "$subnets" ] || [ -z "$group" ]; then echo "Сначала bash deploy/aws/boxes-setup.sh — нет BOX_SUBNETS или BOX_SECURITY_GROUP"; exit 1; fi
echo "  подсети $subnets, группа $group"

say "Образ NVIDIA от AWS (Ubuntu 22.04, драйвер видеокарты уже стоит)"
ami=$(aws ssm get-parameter --name "$IMAGE_PARAM" --query Parameter.Value --output text)
# The name has spaces: it comes last and takes the rest of the line.
read -r root size name < <(aws ec2 describe-images --image-ids "$ami" --query 'Images[0].[RootDeviceName,BlockDeviceMappings[0].Ebs.VolumeSize,Name]' --output text)
echo "  $ami · $name · корневой диск $root, $size ГБ"
if [ "${size:-0}" -gt 100 ]; then echo "  Диск образа больше 100 ГБ — поправь disk у gpu и gpuPro в site/server/boxes.mjs"; exit 1; fi

say "Права серверу: запускать и удалять только машины с видеокартой dotop"
cat > "$tmp/policy.json" <<POLICY
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "RunCardMachines", "Effect": "Allow", "Action": "ec2:RunInstances",
      "Resource": "arn:aws:ec2:$AWS_REGION:$account:instance/*",
      "Condition": { "StringEquals": { "ec2:InstanceType": $TYPES } } },
    { "Sid": "RunCardParts", "Effect": "Allow", "Action": "ec2:RunInstances",
      "Resource": [
        "arn:aws:ec2:$AWS_REGION:$account:volume/*",
        "arn:aws:ec2:$AWS_REGION:$account:network-interface/*",
        "arn:aws:ec2:$AWS_REGION:$account:subnet/*",
        "arn:aws:ec2:$AWS_REGION:$account:security-group/$group",
        "arn:aws:ec2:$AWS_REGION::image/$ami"
      ] },
    { "Sid": "TagThemAtStart", "Effect": "Allow", "Action": "ec2:CreateTags",
      "Resource": "arn:aws:ec2:$AWS_REGION:$account:instance/*",
      "Condition": { "StringEquals": { "ec2:CreateAction": "RunInstances" } } },
    { "Sid": "DeleteOnlyThem", "Effect": "Allow", "Action": "ec2:TerminateInstances",
      "Resource": "arn:aws:ec2:$AWS_REGION:$account:instance/*",
      "Condition": { "StringLike": { "ec2:ResourceTag/dotop-box": "*" } } },
    { "Sid": "SeeThem", "Effect": "Allow", "Action": "ec2:DescribeInstances", "Resource": "*" }
  ]
}
POLICY
aws iam put-role-policy --role-name "$web_role" --policy-name dotop-boxes-gpu --policy-document "file://$tmp/policy.json"
echo "  роль $web_role: политика dotop-boxes-gpu"

say "Настройки сервера"
aws ssm put-parameter --name /prostim/env/BOX_GPU_AMI --type String --value "$ami" --overwrite >/dev/null && echo "  BOX_GPU_AMI=$ami"
aws ssm put-parameter --name /prostim/env/BOX_GPU_ROOT --type String --value "$root" --overwrite >/dev/null && echo "  BOX_GPU_ROOT=$root"

say "Лимит AWS на машины с видеокартой"
limit=$(aws service-quotas get-service-quota --service-code ec2 --quota-code "$QUOTA" --query Quota.Value --output text 2>/dev/null || echo 0)
echo "  сейчас: ${limit%.*} vCPU (одна «Видео T4» или «Видео L4» — 4 vCPU)"
# The site offers the cards only when the limit fits one machine; run this again once AWS raised it.
aws ssm put-parameter --name /prostim/env/BOX_GPU_VCPU --type String --value "${limit%.*}" --overwrite >/dev/null && echo "  BOX_GPU_VCPU=${limit%.*}"
if [ "${1:-}" = "--quota" ]; then
  want="${2:-8}"
  aws service-quotas request-service-quota-increase --service-code ec2 --quota-code "$QUOTA" --desired-value "$want" \
    --query 'RequestedQuota.[Id,Status]' --output text && echo "  запрос на $want vCPU отправлен; статус: aws service-quotas list-requested-service-quota-change-history-by-quota --service-code ec2 --quota-code $QUOTA"
elif [ "${limit%.*}" -lt 4 ]; then
  echo "  Чтобы машины запускались, попроси лимит: bash deploy/aws/gpu-setup.sh --quota 8"
fi

restart
say "Готово: видеокарты включены на сервере${limit:+ (лимит AWS: ${limit%.*} vCPU)}"
