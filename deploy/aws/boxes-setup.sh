#!/bin/bash
# Turns on dotop cloud computers («Облако dotop»): creates what they need in AWS, region eu-north-1, writes the
# server's settings to SSM and restarts the server. Safe to run again. Run on the Mac after
#   aws login --region eu-north-1 --profile prostim
#   bash deploy/aws/boxes-setup.sh            # create or update
#   bash deploy/aws/boxes-setup.sh --remove   # turn off and delete everything except the saved files
#
# What it creates:
#   ECS cluster dotop-boxes (Fargate)      — each computer is one task: its own microVM, nothing shared
#   task definitions dotop-box-arm64, dotop-box-x86_64 — the stock Node.js 22 image; it downloads /box-boot.sh
#   log group /dotop/boxes, 7 days         — what the computers print
#   IAM role dotop-box-execution           — ECS writes those logs with it; the computers get no AWS rights at all
#   security group dotop-box               — outgoing only: nobody can connect to a computer, nor one to another
#   S3 bucket dotop-boxes-<project>-eu-north-1 — files between sessions, private
#   inline policy dotop-boxes on the web server's role — start/stop the computers, pass that role, keep the files
#   SSM /prostim/env/BOX_*                 — the server's settings
# Nothing costs money while no computer runs, except S3 for the saved files (~$0.025 per GB a month).
set -euo pipefail
export AWS_PROFILE="${AWS_PROFILE:-prostim}" AWS_REGION=eu-north-1 AWS_DEFAULT_REGION=eu-north-1 AWS_PAGER=""
INSTANCE="${INSTANCE:-i-00bebee882840e850}"   # the web server
CLUSTER=dotop-boxes
LOGS=/dotop/boxes
EXEC_ROLE=dotop-box-execution
SG_NAME=dotop-box
IMAGE=public.ecr.aws/docker/library/node:22
SITE=https://d2pkpkgmgzhbfy.cloudfront.net
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
say() { printf '\n▸ %s\n' "$*"; }

account=$(aws sts get-caller-identity --query Account --output text)
exec_arn="arn:aws:iam::$account:role/$EXEC_ROLE"
bucket="dotop-boxes-$account-$AWS_REGION"
vpc=$(aws ec2 describe-instances --instance-ids "$INSTANCE" --query 'Reservations[0].Instances[0].VpcId' --output text)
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
  say "Выключаю облачные компьютеры в проекте $account"
  for name in BOX_RUNNER BOX_CLUSTER BOX_TASK_ARM BOX_TASK_X86 BOX_SUBNETS BOX_SECURITY_GROUP BOX_BUCKET; do
    aws ssm delete-parameter --name "/prostim/env/$name" 2>/dev/null && echo "  удалён /prostim/env/$name" || true
  done
  restart
  for task in $(aws ecs list-tasks --cluster "$CLUSTER" --query 'taskArns[]' --output text 2>/dev/null || true); do
    aws ecs stop-task --cluster "$CLUSTER" --task "$task" --reason "dotop: облачные компьютеры выключены" >/dev/null
  done
  aws iam delete-role-policy --role-name "$web_role" --policy-name dotop-boxes 2>/dev/null || true
  for family in dotop-box-arm64 dotop-box-x86_64; do
    for revision in $(aws ecs list-task-definitions --family-prefix "$family" --query 'taskDefinitionArns[]' --output text); do
      aws ecs deregister-task-definition --task-definition "$revision" >/dev/null
      aws ecs delete-task-definitions --task-definitions "$revision" >/dev/null 2>&1 || true
    done
  done
  aws ecs delete-cluster --cluster "$CLUSTER" >/dev/null 2>&1 || true
  sg=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values="$vpc" Name=group-name,Values="$SG_NAME" --query 'SecurityGroups[0].GroupId' --output text)
  if [ "$sg" != "None" ]; then
    # The stopped tasks let go of their network cards within a minute or two.
    for attempt in $(seq 1 20); do aws ec2 delete-security-group --group-id "$sg" 2>/dev/null && break; sleep 10; done
  fi
  aws iam delete-role-policy --role-name "$EXEC_ROLE" --policy-name logs 2>/dev/null || true
  aws iam delete-role --role-name "$EXEC_ROLE" 2>/dev/null || true
  aws logs delete-log-group --log-group-name "$LOGS" 2>/dev/null || true
  echo
  echo "Готово. Файлы людей остались в s3://$bucket — удалить их навсегда:"
  echo "  aws s3 rb s3://$bucket --force --profile $AWS_PROFILE"
  exit 0
fi

say "Проект $account, регион $AWS_REGION"
echo "План: $(aws freetier get-account-plan-state --query accountPlanType --output text 2>/dev/null || echo 'не удалось узнать')"

say "Кластер $CLUSTER"
# ECS sets up the network cards of tasks with its service-linked role; most projects already have it.
aws iam create-service-linked-role --aws-service-name ecs.amazonaws.com >/dev/null 2>&1 || true
# A role created just now takes a few seconds before ECS can use it.
for attempt in $(seq 1 12); do
  aws ecs create-cluster --cluster-name "$CLUSTER" --capacity-providers FARGATE >/dev/null 2>"$tmp/cluster.err" && break
  grep -q "service linked role" "$tmp/cluster.err" && [ "$attempt" -lt 12 ] || { cat "$tmp/cluster.err" >&2; exit 1; }
  sleep 5
done
aws logs create-log-group --log-group-name "$LOGS" 2>/dev/null || true
aws logs put-retention-policy --log-group-name "$LOGS" --retention-in-days 7

say "Роль $EXEC_ROLE: только логи"
cat > "$tmp/trust.json" <<EOF
{"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "ecs-tasks.amazonaws.com"}, "Action": "sts:AssumeRole",
  "Condition": {"StringEquals": {"aws:SourceAccount": "$account"}, "ArnLike": {"aws:SourceArn": "arn:aws:ecs:$AWS_REGION:$account:*"}}}]}
EOF
if aws iam get-role --role-name "$EXEC_ROLE" >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$EXEC_ROLE" --policy-document "file://$tmp/trust.json"
else
  aws iam create-role --role-name "$EXEC_ROLE" --assume-role-policy-document "file://$tmp/trust.json" \
    --description "dotop cloud computers: ECS writes their logs" >/dev/null
fi
cat > "$tmp/exec.json" <<EOF
{"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
  "Resource": "arn:aws:logs:$AWS_REGION:$account:log-group:$LOGS:*"}]}
EOF
aws iam put-role-policy --role-name "$EXEC_ROLE" --policy-name logs --policy-document "file://$tmp/exec.json"

say "Сеть: VPC сервера $vpc, группа $SG_NAME без входящих подключений"
subnets=$(aws ec2 describe-subnets --filters Name=vpc-id,Values="$vpc" Name=map-public-ip-on-launch,Values=true \
  --query 'Subnets[].SubnetId' --output text | tr '\t' ',')
[ -n "$subnets" ] || subnets=$(aws ec2 describe-instances --instance-ids "$INSTANCE" --query 'Reservations[0].Instances[0].SubnetId' --output text)
sg=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values="$vpc" Name=group-name,Values="$SG_NAME" --query 'SecurityGroups[0].GroupId' --output text)
if [ "$sg" = "None" ] || [ -z "$sg" ]; then
  sg=$(aws ec2 create-security-group --vpc-id "$vpc" --group-name "$SG_NAME" \
    --description "dotop cloud computers: outgoing only" --query GroupId --output text)
fi
echo "  подсети $subnets, группа $sg"

say "Файлы: s3://$bucket"
if ! aws s3api head-bucket --bucket "$bucket" 2>/dev/null; then
  aws s3api create-bucket --bucket "$bucket" --create-bucket-configuration LocationConstraint="$AWS_REGION" >/dev/null
fi
aws s3api put-public-access-block --bucket "$bucket" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-lifecycle-configuration --bucket "$bucket" --lifecycle-configuration \
  '{"Rules": [{"ID": "unfinished-uploads", "Status": "Enabled", "Filter": {"Prefix": ""}, "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 1}}]}'

say "Описания задач"
for arch in arm64 x86_64; do
  cpu_arch=$([ "$arch" = arm64 ] && echo ARM64 || echo X86_64)
  cat > "$tmp/task-$arch.json" <<EOF
{
  "family": "dotop-box-$arch",
  "requiresCompatibilities": ["FARGATE"],
  "networkMode": "awsvpc",
  "cpu": "2048",
  "memory": "4096",
  "runtimePlatform": {"cpuArchitecture": "$cpu_arch", "operatingSystemFamily": "LINUX"},
  "ephemeralStorage": {"sizeInGiB": 30},
  "executionRoleArn": "$exec_arn",
  "containerDefinitions": [{
    "name": "box",
    "image": "$IMAGE",
    "essential": true,
    "command": ["bash", "-c", "curl -fsSL \"\$DOTOP_SERVER/box-boot.sh\" -o /tmp/boot.sh && exec bash /tmp/boot.sh"],
    "stopTimeout": 120,
    "linuxParameters": {"initProcessEnabled": true},
    "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "$LOGS", "awslogs-region": "$AWS_REGION", "awslogs-stream-prefix": "$arch"}}
  }]
}
EOF
  aws ecs register-task-definition --cli-input-json "file://$tmp/task-$arch.json" --query taskDefinition.taskDefinitionArn --output text | sed 's/^/  /'
done

say "Права сервера: роль $web_role, политика dotop-boxes"
cat > "$tmp/web.json" <<EOF
{"Version": "2012-10-17", "Statement": [
  {"Sid": "StartBoxes", "Effect": "Allow", "Action": "ecs:RunTask",
   "Resource": ["arn:aws:ecs:$AWS_REGION:$account:task-definition/dotop-box-arm64:*", "arn:aws:ecs:$AWS_REGION:$account:task-definition/dotop-box-x86_64:*"],
   "Condition": {"ArnEquals": {"ecs:cluster": "arn:aws:ecs:$AWS_REGION:$account:cluster/$CLUSTER"}}},
  {"Sid": "WatchBoxes", "Effect": "Allow", "Action": ["ecs:StopTask", "ecs:DescribeTasks"], "Resource": "arn:aws:ecs:$AWS_REGION:$account:task/$CLUSTER/*"},
  {"Sid": "PassLogsRole", "Effect": "Allow", "Action": "iam:PassRole", "Resource": "$exec_arn",
   "Condition": {"StringEquals": {"iam:PassedToService": "ecs-tasks.amazonaws.com"}}},
  {"Sid": "BoxFiles", "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload"], "Resource": "arn:aws:s3:::$bucket/boxes/*"}
]}
EOF
aws iam put-role-policy --role-name "$web_role" --policy-name dotop-boxes --policy-document "file://$tmp/web.json"

say "Настройки сервера в SSM"
put() { aws ssm put-parameter --name "/prostim/env/$1" --type String --value "$2" --overwrite >/dev/null; echo "  /prostim/env/$1 = $2"; }
put BOX_RUNNER ecs
put BOX_CLUSTER "$CLUSTER"
put BOX_TASK_ARM dotop-box-arm64
put BOX_TASK_X86 dotop-box-x86_64
put BOX_SUBNETS "$subnets"
put BOX_SECURITY_GROUP "$sg"
put BOX_BUCKET "$bucket"

restart
echo
echo "Готово: «Облако dotop» включено — $SITE/#/ai/connect/box"
echo "Логи компьютеров: CloudWatch → Log groups → $LOGS. Выключить всё: bash deploy/aws/boxes-setup.sh --remove"
