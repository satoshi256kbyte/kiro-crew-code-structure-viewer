// IaC の構成図(Terraform)のテスト用の、リポジトリの中身(test/fixtures/change-tree.ts から呼ぶ)。テストのコードだけが使う。
//
// 基準(main の最初のコミット)の中身: infra/ に、VPC、サブネット、セキュリティグループ(ssh は変数で 10.0.0.0/8 に限る)、IAM の決め、
//   データベース、S3、消える予定の EC2、広い決め(wide)と、全世界に開いた 443(open)、経路表、状態と変数の値のファイル
// feature/iac: 変更を、次のとおり入れる(アサーションは、test/e2e-web/IaCの構成図/iac-diagram.spec.ts)
//   - 変数 ssh_cidr を 0.0.0.0/0 にする → aws_security_group.web は、全世界から 22 が開く(通信経路が開いた)
//   - aws_iam_policy.app に s3:* と Resource * を足す(権限が広がった)
//   - aws_instance.old を消す。aws_instance.web(count = 2)を足す。aws_s3_bucket.news(for_each)、aws_security_group.dyn(dynamic)、
//     aws_s3_bucket.marks(名前に < と & と日本語。KMS の鍵は extra.tf にある、変更のないリソース)を足す。module.net を足す
//   - aws_db_instance.db の password を変える(値は伏せる)。データ(data)を 1 つ足す
//   - 経路表 aws_route_table.public は、コメントだけ変える(更新にならない)
//   - terraform.tfvars を変え、terraform.tfstate を足す(読まない)
//   - infra/legacy.tf.json を足す(JSON の形)
// feature/iac-narrow: aws_iam_policy.wide を s3:* に狭め(黄)、aws_security_group.open を 10.0.0.0/8 に閉じる(緑)
export const IAC_BASE_FILES: Readonly<Record<string, string>> = {
  "infra/main.tf": `variable "ssh_cidr" {
  default = "10.0.0.0/8"
}

resource "aws_vpc" "main" {
  cidr_block = "10.0.0.0/16"
}

resource "aws_subnet" "a" {
  vpc_id     = aws_vpc.main.id
  cidr_block = "10.0.1.0/24"
}

resource "aws_security_group" "web" {
  name   = "web"
  vpc_id = aws_vpc.main.id

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.ssh_cidr]
  }
}

resource "aws_security_group" "open" {
  name   = "open"
  vpc_id = aws_vpc.main.id

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_iam_policy" "app" {
  name = "app"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:GetObject"]
      Resource = "arn:aws:s3:::data/*"
    }]
  })
}

resource "aws_iam_policy" "wide" {
  name = "wide"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["*"]
      Resource = "*"
    }]
  })
}

resource "aws_db_instance" "db" {
  identifier          = "db"
  password            = "secret1"
  publicly_accessible = false
}

resource "aws_s3_bucket" "logs" {
  bucket = "logs"
}

resource "aws_instance" "old" {
  ami       = "ami-1"
  subnet_id = aws_subnet.a.id
}
`,
  "infra/network.tf": `resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
}
`,
  "infra/extra.tf": `resource "aws_kms_key" "k" {
  description = "key"
}

resource "aws_sns_topic" "unrelated" {
  name = "unrelated"
}
`,
  "infra/modules/net/main.tf": `resource "aws_vpc" "inner" {
  cidr_block = "10.9.0.0/16"
}
`,
  "infra/terraform.tfvars": 'password = "from-tfvars"\n',
};

/** feature/iac の、変えたあとの中身。 */
const IAC_HEAD_FILES: Readonly<Record<string, string>> = {
  "infra/main.tf": (IAC_BASE_FILES["infra/main.tf"] ?? "")
    .replace('default = "10.0.0.0/8"', 'default = "0.0.0.0/0"')
    .replace('Action   = ["s3:GetObject"]', 'Action   = ["s3:GetObject", "s3:*"]')
    .replace('Resource = "arn:aws:s3:::data/*"', 'Resource = "*"')
    .replace('password            = "secret1"', 'password            = "secret2"')
    .replace(
      /resource "aws_instance" "old" \{[^}]*\}\n/,
      `resource "aws_instance" "web" {
  count     = 2
  ami       = "ami-2"
  subnet_id = aws_subnet.a.id
  vpc_security_group_ids = [aws_security_group.web.id]
}

resource "aws_s3_bucket" "news" {
  for_each = toset(["a", "b"])
  bucket   = "news-\${each.key}"
}

resource "aws_security_group" "dyn" {
  name = "dyn"
  dynamic "ingress" {
    for_each = var.ports
    content {
      from_port = ingress.value
    }
  }
}

resource "aws_s3_bucket" "marks" {
  bucket     = "<b>&amp;日本語"
  kms_key_id = aws_kms_key.k.arn
}

data "aws_caller_identity" "me" {}
`,
    ),
  "infra/network.tf": `# コメントだけを変える
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
}

module "net" {
  source = "./modules/net"
}
`,
  "infra/terraform.tfvars": 'password = "changed"\n',
  "infra/terraform.tfstate": '{"version": 4}\n',
  "infra/legacy.tf.json": JSON.stringify({
    resource: { aws_sns_topic: { legacy: { name: "legacy" } } },
  }),
};

const IAC_NARROW_FILES: Readonly<Record<string, string>> = {
  "infra/main.tf": (IAC_BASE_FILES["infra/main.tf"] ?? "")
    .replace('Action   = ["*"]', 'Action   = ["s3:*"]')
    .replace('cidr_blocks = ["0.0.0.0/0"]', 'cidr_blocks = ["10.0.0.0/8"]'),
};

type Write = (dir: string, path: string, content: string) => void;
type Git = (dir: string, ...args: string[]) => string;

export function putIacBaseFiles(dir: string, put: Write): void {
  for (const [path, content] of Object.entries(IAC_BASE_FILES)) put(dir, path, content);
}

/** 基準(main)から、IaC のブランチを切る。終わったら、切ったブランチのまま返す。 */
export function addIacBranches(dir: string, put: Write, git: Git): void {
  git(dir, "checkout", "-q", "-b", "feature/iac", "main");
  for (const [path, content] of Object.entries(IAC_HEAD_FILES)) put(dir, path, content);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "iac");

  git(dir, "checkout", "-q", "-b", "feature/iac-narrow", "main");
  for (const [path, content] of Object.entries(IAC_NARROW_FILES)) put(dir, path, content);
  git(dir, "commit", "-q", "-am", "iac narrow");
}
