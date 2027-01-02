// IaC の構成図(CloudFormation と CDK)のテスト用の、リポジトリの中身(test/fixtures/change-tree.ts から呼ぶ)。テストのコードだけが使う。
//
// 基準(main の最初のコミット)の中身:
//   cfn/stack.yaml   : YAML の短い書き方のテンプレート。Vpc、Subnet、WebSg(ssh を、パラメーター SshCidr の 10.0.0.0/8 に限る)、AppPolicy(s3:GetObject)、Logs、Queue
//   cfn/legacy.json  : JSON のテンプレート(feature/cfn で、消す)
//   cfn/settings.yaml、cfn/data.json : テンプレートでない YAML、JSON
//   cdk/cdk.out/ChatStack.template.json : コミットされた、CDK の出力(cdk.json は、ない)
// feature/cfn: テンプレートを変える(アサーションは、test/e2e-web/CloudFormationとCDKの構成図/cloudformation-cdk.spec.ts)
//   - SshCidr の既定値を 0.0.0.0/0 にする → WebSg は、全世界から 22 が開く(通信経路が開いた)
//   - AppPolicy に s3:* を足す(権限が広がった)。Queue の設定を変える(更新)。Topic を足す(追加。Queue を使う)
//   - cfn/legacy.json を消す(削除)。settings.yaml、data.json は、テンプレートでないまま変える
//   - cfn/nested.yaml(決まらない条件、入れ子のスタック)、cfn/macro.yaml(Transform)、cfn/bomb.yaml(YAML の爆弾)を足す
// feature/cdk: コミットされた cdk.out を、基準から変える(Role に管理者の権限、Queue を足す、Topic を消す)
// feature/iac-multi: Terraform(公開の S3)、CloudFormation(s3:*)、CDK(管理者の権限)を、1 つずつ変える
// feature/cdk-none: api/cdk.json だけを足す(cdk.out がない)
// feature/cdk-nobase: stack2/cdk.json と、stack2/cdk.out を足す(基準に、cdk.out がない)
const STACK = (
  ssh: string,
  actions: string,
  queue: number,
  extra: string,
): string => `AWSTemplateFormatVersion: "2010-09-09"
Parameters:
  SshCidr:
    Type: String
    Default: ${ssh}
Resources:
  Vpc:
    Type: AWS::EC2::VPC
    Properties:
      CidrBlock: 10.0.0.0/16
  Subnet:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: 10.0.1.0/24
  WebSg:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: web
      VpcId: !Ref Vpc
      SecurityGroupIngress:
        - IpProtocol: tcp
          FromPort: 22
          ToPort: 22
          CidrIp: !Ref SshCidr
  AppPolicy:
    Type: AWS::IAM::ManagedPolicy
    Properties:
      PolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Action: [${actions}]
            Resource: !GetAtt Logs.Arn
  Logs:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Sub "logs-\${AWS::AccountId}"
  Queue:
    Type: AWS::SQS::Queue
    Properties:
      DelaySeconds: ${String(queue)}
${extra}`;

const TOPIC = `  Topic:
    Type: AWS::SNS::Topic
    DependsOn: Queue
    Properties:
      TopicName: <b>&amp;日本語
`;

const LEGACY = JSON.stringify(
  { Resources: { OldQueue: { Type: "AWS::SQS::Queue", Properties: { QueueName: "old" } } } },
  null,
  2,
);

/** CDK の出力の、テンプレート(`aws:cdk:path` 付き)。 */
function chatStack(adminRole: boolean, extra: boolean): string {
  const arn = (policy: string): unknown => ({
    "Fn::Join": ["", ["arn:", { Ref: "AWS::Partition" }, `:iam::aws:policy/${policy}`]],
  });
  const resources: Record<string, unknown> = {
    ChatFunctionServiceRole1A2B: {
      Type: "AWS::IAM::Role",
      Properties: {
        AssumeRolePolicyDocument: {
          Version: "2012-10-17",
          Statement: [
            {
              Effect: "Allow",
              Action: "sts:AssumeRole",
              Principal: { Service: "lambda.amazonaws.com" },
            },
          ],
        },
        ManagedPolicyArns: [arn(adminRole ? "AdministratorAccess" : "ReadOnlyAccess")],
      },
      Metadata: { "aws:cdk:path": "ChatStack/ChatFunction/ServiceRole/Resource" },
    },
    ChatFunction3C4D: {
      Type: "AWS::Lambda::Function",
      Properties: {
        Role: { "Fn::GetAtt": ["ChatFunctionServiceRole1A2B", "Arn"] },
        Runtime: "nodejs22.x",
      },
      DependsOn: ["ChatFunctionServiceRole1A2B"],
      Metadata: { "aws:cdk:path": "ChatStack/ChatFunction/Resource" },
    },
    UploadsBucket5E6F: {
      Type: "AWS::S3::Bucket",
      Properties: { BucketName: { "Fn::Join": ["", ["uploads-", { Ref: "AWS::AccountId" }]] } },
      Metadata: { "aws:cdk:path": "ChatStack/Uploads/Resource" },
    },
  };
  if (extra) {
    resources["JobsQueue7A8B"] = {
      Type: "AWS::SQS::Queue",
      Properties: {},
      Metadata: { "aws:cdk:path": "ChatStack/Jobs/Resource" },
    };
  } else {
    resources["AuditTopic9C0D"] = {
      Type: "AWS::SNS::Topic",
      Properties: {},
      Metadata: { "aws:cdk:path": "ChatStack/Audit/Resource" },
    };
  }
  return JSON.stringify({ Resources: resources }, null, 2);
}

/** YAML の爆弾(エイリアスを 10 段、9 倍ずつ広げる)。 */
function bomb(): string {
  const lines = [
    "AWSTemplateFormatVersion: x",
    "Resources: {}",
    "a: &a [x, x, x, x, x, x, x, x, x]",
  ];
  let prev = "a";
  for (let i = 0; i < 9; i += 1) {
    const name = String.fromCharCode(98 + i);
    lines.push(`${name}: &${name} [${Array<string>(9).fill(`*${prev}`).join(", ")}]`);
    prev = name;
  }
  return `${lines.join("\n")}\n`;
}

const NESTED = `AWSTemplateFormatVersion: "2010-09-09"
Parameters:
  Env:
    Type: String
Conditions:
  IsProd: !Equals [!Ref Env, prod]
Resources:
  ProdOnly:
    Type: AWS::SQS::Queue
    Condition: IsProd
  Inner:
    Type: AWS::CloudFormation::Stack
    Properties:
      TemplateURL: https://example.com/inner.yaml
  Imported:
    Type: AWS::SQS::Queue
    Properties:
      QueueName: !ImportValue SharedName
`;

const MACRO = `Transform: AWS::Serverless-2016-10-31
Resources:
  Fn:
    Type: AWS::Serverless::Function
    Properties:
      Handler: index.handler
`;

type Write = (dir: string, path: string, content: string) => void;
type Git = (dir: string, ...args: string[]) => string;

const BASE_FILES: Readonly<Record<string, string>> = {
  "cfn/stack.yaml": STACK("10.0.0.0/8", "s3:GetObject", 1, ""),
  "cfn/legacy.json": LEGACY,
  "cfn/settings.yaml": "name: sample\nitems:\n  - a\n",
  "cfn/data.json": '{"name":"sample","items":["a"]}\n',
  "cdk/cdk.out/ChatStack.template.json": chatStack(false, false),
  "cdk/cdk.out/manifest.json": '{"version":"1"}\n',
};

export function putIacCfnBaseFiles(dir: string, put: Write): void {
  for (const [path, content] of Object.entries(BASE_FILES)) put(dir, path, content);
}

/** 基準(main)から、CloudFormation と CDK のブランチを切る。 */
export function addIacCfnBranches(dir: string, put: Write, git: Git): void {
  const commit = (message: string): void => {
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", message);
  };

  git(dir, "checkout", "-q", "-b", "feature/cfn", "main");
  put(dir, "cfn/stack.yaml", STACK("0.0.0.0/0", "s3:GetObject, s3:*", 2, TOPIC));
  git(dir, "rm", "-q", "cfn/legacy.json");
  put(dir, "cfn/settings.yaml", "name: sample\nitems:\n  - b\n");
  put(dir, "cfn/data.json", '{"name":"sample","items":["b"]}\n');
  put(dir, "cfn/nested.yaml", NESTED);
  put(dir, "cfn/macro.yaml", MACRO);
  put(dir, "cfn/bomb.yaml", bomb());
  commit("cfn");

  git(dir, "checkout", "-q", "-b", "feature/cdk", "main");
  put(dir, "cdk/cdk.out/ChatStack.template.json", chatStack(true, true));
  commit("cdk");

  git(dir, "checkout", "-q", "-b", "feature/iac-multi", "main");
  put(
    dir,
    "infra/extra.tf",
    `${BASE_EXTRA}\nresource "aws_s3_bucket" "pub" {\n  bucket = "pub"\n  acl    = "public-read"\n}\n`,
  );
  put(dir, "cfn/stack.yaml", STACK("10.0.0.0/8", "s3:GetObject, s3:*", 1, ""));
  put(dir, "cdk/cdk.out/ChatStack.template.json", chatStack(true, false));
  commit("multi");

  git(dir, "checkout", "-q", "-b", "feature/cdk-none", "main");
  put(dir, "api/cdk.json", '{"app":"npx ts-node app.ts"}\n');
  commit("cdk none");

  git(dir, "checkout", "-q", "-b", "feature/cdk-nobase", "main");
  put(dir, "stack2/cdk.json", "{}\n");
  put(dir, "stack2/cdk.out/Other.template.json", chatStack(true, true));
  commit("cdk nobase");
}

/** `infra/extra.tf` の、基準の中身(test/fixtures/iac.ts と同じ)。 */
const BASE_EXTRA = `resource "aws_kms_key" "k" {
  description = "key"
}

resource "aws_sns_topic" "unrelated" {
  name = "unrelated"
}
`;
