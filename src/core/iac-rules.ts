// 権限と通信経路の「決めごと」の表(docs/IaCの判定.md)。足すときは、RULES に、種類の名前と、決めごとを返す関数を足す。
// 同じ種類の、前と後の決めごとの、危険の大きさの合計を比べて、広がったか、狭まったかを決める(src/core/iac-diagram.ts)。
import { HclRef, HclUnresolved, type IacValue } from "./iac-model";

export type GrantCategory = "permission" | "network";

export interface Grant {
  readonly category: GrantCategory;
  /** 同じ決めごとを、1 つと数えるための鍵。 */
  readonly key: string;
  /** 危険の大きさ。小(1)、中(2)、大(3)。 */
  readonly level: 1 | 2 | 3;
  /** 「〜が増えた」「〜が減った」に続ける前の、決めごとの説明。 */
  readonly label: string;
}

type Config = { readonly [key: string]: IacValue };
type Rule = (config: Config | null) => Grant[];

const isObject = (v: IacValue | undefined): v is { readonly [key: string]: IacValue } =>
  v !== undefined &&
  v !== null &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  !(v instanceof HclRef) &&
  !(v instanceof HclUnresolved);

/** 文字、または文字の一覧を、文字の一覧にする。文字でないもの(未解決など)は、読み捨てる。 */
function texts(v: IacValue | undefined): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  return [];
}

function objects(v: IacValue | undefined): { readonly [key: string]: IacValue }[] {
  return Array.isArray(v) ? v.filter(isObject) : [];
}

const WORLD = new Set(["0.0.0.0/0", "::/0"]);
const SENSITIVE_PORTS = [22, 3389, 1433, 1521, 3306, 5432, 5439, 6379, 9200, 11211, 27017];
const ALL_PORTS_TO = 65535;

// --- 権限 ---

function grantsOfPolicy(policy: IacValue | undefined): Grant[] {
  let doc = policy;
  if (typeof doc === "string") {
    try {
      doc = JSON.parse(doc) as IacValue;
    } catch {
      return [];
    }
  }
  if (!isObject(doc)) return [];
  const raw = doc["Statement"] ?? doc["statement"];
  const statements = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  const out = new Map<string, Grant>();
  const put = (key: string, level: 1 | 2 | 3, label: string): void => {
    out.set(key, { category: "permission", key, level, label });
  };
  for (const statement of statements.filter(isObject)) {
    const effect = statement["Effect"] ?? statement["effect"];
    if (typeof effect === "string" && effect.toLowerCase() !== "allow") continue;
    for (const action of texts(statement["Action"])) {
      if (action === "*") put("action:*", 3, "すべての操作(*)を許す決め");
      else if (action.endsWith(":*")) {
        put(`action:${action}`, 2, `${action.slice(0, -2)} のすべての操作(${action})を許す決め`);
      }
    }
    if (texts(statement["Resource"]).includes("*")) {
      put("resource:*", 1, "すべてのリソース(*)を対象にする決め");
    }
    const principal = statement["Principal"];
    const anyone =
      principal === "*" ||
      (isObject(principal) && ["AWS", "*"].some((k) => texts(principal[k]).includes("*")));
    if (anyone) put("principal:*", 3, "だれでも(*)を対象にする決め");
  }
  return [...out.values()];
}

const policyRule =
  (attr: string): Rule =>
  (config) =>
    grantsOfPolicy(config?.[attr]);

const attachmentRule: Rule = (config) =>
  texts(config?.["policy_arn"]).some((arn) => arn.endsWith("/AdministratorAccess"))
    ? [
        {
          category: "permission",
          key: "managed:admin",
          level: 3,
          label: "管理者の権限(AdministratorAccess)を付ける決め",
        },
      ]
    : [];

const ACL_LEVEL: Readonly<Record<string, 2 | 3>> = {
  "public-read-write": 3,
  "public-read": 2,
  "authenticated-read": 2,
};
const ACL_LABEL: Readonly<Record<string, string>> = {
  "public-read-write": "S3 を、だれでも読める、書ける(public-read-write)決め",
  "public-read": "S3 を、だれでも読める(public-read)決め",
  "authenticated-read": "S3 を、AWS の利用者なら、だれでも読める(authenticated-read)決め",
};

const aclRule: Rule = (config) => {
  const acl = texts(config?.["acl"])[0];
  const level = acl === undefined ? undefined : ACL_LEVEL[acl];
  if (acl === undefined || level === undefined) return [];
  return [{ category: "permission", key: `s3-acl:${acl}`, level, label: ACL_LABEL[acl] ?? acl }];
};

const PUBLIC_ACCESS_BLOCKS = [
  "block_public_acls",
  "block_public_policy",
  "ignore_public_acls",
  "restrict_public_buckets",
] as const;

/** 書かれていないときは `false`(Terraform の既定)。リソースがない(null)ときも、4 つとも `false` とみなす。 */
const publicAccessBlockRule: Rule = (config) =>
  PUBLIC_ACCESS_BLOCKS.filter((name) => config === null || config[name] !== true)
    // 未解決の値は、決められないので、数えない
    .filter((name) => !(config?.[name] instanceof HclUnresolved))
    .map((name) => ({
      category: "permission" as const,
      key: `s3-pab:${name}`,
      level: 2 as const,
      label: `S3 の公開の遮断(${name})が、働いていない状態`,
    }));

// --- 通信経路 ---

const toNumber = (v: IacValue | undefined): number | null => {
  if (typeof v === "number") return v;
  if (typeof v === "string" && /^-?\d+$/.test(v)) return Number(v);
  return null;
};

function portText(from: number | null, to: number | null, all: boolean): string {
  if (all) return "すべてのポート";
  if (from === null || to === null) return "決められないポート";
  return from === to ? `${String(from)} 番のポート` : `${String(from)}〜${String(to)} 番のポート`;
}

function portLevel(from: number | null, to: number | null, all: boolean): 1 | 2 | 3 {
  if (all) return 3;
  if (from === null || to === null) return 2;
  if (SENSITIVE_PORTS.some((p) => from <= p && p <= to)) return 3;
  return from === to && (from === 80 || from === 443) ? 1 : 2;
}

/** 全世界からの、入ってくる通信の決めごと 1 つ。`protocol` は、書かれた文字(`-1` は、すべて)。 */
function ingress(cidr: string, protocol: string, from: number | null, to: number | null): Grant {
  const all = protocol === "-1" || (from === 0 && to === ALL_PORTS_TO);
  const name = protocol === "-1" ? "すべてのプロトコル" : protocol;
  return {
    category: "network",
    key: `ingress:${protocol}:${String(from)}-${String(to)}:${cidr}`,
    level: portLevel(from, to, all),
    label: `全世界(${cidr})から、${name} の ${portText(from, to, all)}へ入れる決め`,
  };
}

const protocolOf = (v: IacValue | undefined): string => {
  if (typeof v === "number") return String(v);
  return typeof v === "string" ? v : "-1";
};

/** 1 つの入ってくる通信の決め(セキュリティグループの `ingress` ブロックなど)から。 */
function ingressFrom(
  item: { readonly [key: string]: IacValue },
  cidrs: readonly string[],
  protocolKey: string,
): Grant[] {
  return cidrs
    .filter((c) => WORLD.has(c))
    .map((c) =>
      ingress(
        c,
        protocolOf(item[protocolKey]),
        toNumber(item["from_port"]),
        toNumber(item["to_port"]),
      ),
    );
}

const securityGroupRule: Rule = (config) =>
  objects(config?.["ingress"]).flatMap((item) =>
    ingressFrom(
      item,
      [...texts(item["cidr_blocks"]), ...texts(item["ipv6_cidr_blocks"])],
      "protocol",
    ),
  );

const securityGroupRuleRule: Rule = (config) =>
  config !== null && config["type"] === "ingress"
    ? ingressFrom(
        config,
        [...texts(config["cidr_blocks"]), ...texts(config["ipv6_cidr_blocks"])],
        "protocol",
      )
    : [];

const vpcIngressRule: Rule = (config) =>
  config === null
    ? []
    : ingressFrom(
        config,
        [...texts(config["cidr_ipv4"]), ...texts(config["cidr_ipv6"])],
        "ip_protocol",
      );

const allowed = (item: { readonly [key: string]: IacValue }): boolean =>
  texts(item["action"] ?? item["rule_action"]).some((a) => a.toLowerCase() === "allow");

const networkAclRule: Rule = (config) =>
  objects(config?.["ingress"])
    .filter(allowed)
    .flatMap((item) =>
      ingressFrom(
        item,
        [...texts(item["cidr_block"]), ...texts(item["ipv6_cidr_block"])],
        "protocol",
      ),
    );

const networkAclRuleRule: Rule = (config) =>
  config !== null && config["egress"] !== true && allowed(config)
    ? ingressFrom(
        config,
        [...texts(config["cidr_block"]), ...texts(config["ipv6_cidr_block"])],
        "protocol",
      )
    : [];

function isInternetGateway(v: IacValue | undefined): boolean {
  if (v instanceof HclRef) return v.path.startsWith("aws_internet_gateway.");
  return typeof v === "string" && v.startsWith("igw-");
}

/** 全世界への道が、インターネットゲートウェイを通る。 */
function routeGrants(
  item: { readonly [key: string]: IacValue },
  cidrKeys: readonly string[],
): Grant[] {
  if (!isInternetGateway(item["gateway_id"])) return [];
  return cidrKeys
    .flatMap((k) => texts(item[k]))
    .filter((c) => WORLD.has(c))
    .map((cidr) => ({
      category: "network" as const,
      key: `route:igw:${cidr}`,
      level: 2 as const,
      label: `全世界(${cidr})へ、インターネットゲートウェイを通る道`,
    }));
}

const routeRule: Rule = (config) =>
  config === null
    ? []
    : routeGrants(config, ["destination_cidr_block", "destination_ipv6_cidr_block"]);

const routeTableRule: Rule = (config) =>
  objects(config?.["route"]).flatMap((item) =>
    routeGrants(item, ["cidr_block", "ipv6_cidr_block"]),
  );

const subnetRule: Rule = (config) =>
  config?.["map_public_ip_on_launch"] === true
    ? [
        {
          category: "network",
          key: "subnet:public-ip",
          level: 2,
          label: "起動したものに、公開の住所を自動で付ける決め",
        },
      ]
    : [];

const dbRule: Rule = (config) =>
  config?.["publicly_accessible"] === true
    ? [
        {
          category: "network",
          key: "db:public",
          level: 3,
          label: "データベースを、インターネットから届く状態にする決め",
        },
      ]
    : [];

const RULES: Readonly<Record<string, readonly Rule[]>> = {
  aws_iam_policy: [policyRule("policy")],
  aws_iam_role_policy: [policyRule("policy")],
  aws_iam_user_policy: [policyRule("policy")],
  aws_iam_group_policy: [policyRule("policy")],
  aws_iam_role: [policyRule("assume_role_policy")],
  aws_s3_bucket_policy: [policyRule("policy")],
  aws_iam_role_policy_attachment: [attachmentRule],
  aws_iam_user_policy_attachment: [attachmentRule],
  aws_iam_group_policy_attachment: [attachmentRule],
  aws_iam_policy_attachment: [attachmentRule],
  aws_s3_bucket_acl: [aclRule],
  aws_s3_bucket: [aclRule],
  aws_s3_bucket_public_access_block: [publicAccessBlockRule],
  aws_security_group: [securityGroupRule],
  aws_security_group_rule: [securityGroupRuleRule],
  aws_vpc_security_group_ingress_rule: [vpcIngressRule],
  aws_network_acl: [networkAclRule],
  aws_network_acl_rule: [networkAclRuleRule],
  aws_route: [routeRule],
  aws_route_table: [routeTableRule],
  aws_subnet: [subnetRule],
  aws_db_instance: [dbRule],
};

/**
 * 1 つのリソースの、決めごと。`config` が null は、リソースがない(追加の前、削除の後)こと。
 * 表にない種類は、決めごとがない。同じ鍵は、1 つにする。
 */
export function grantsOf(type: string, config: Config | null): Grant[] {
  const rules = RULES[type];
  if (rules === undefined) return [];
  const byKey = new Map<string, Grant>();
  for (const rule of rules) for (const grant of rule(config)) byKey.set(grant.key, grant);
  return [...byKey.values()];
}

/** 決めごとの、危険の大きさの合計。 */
export const scoreOf = (grants: readonly Grant[]): number =>
  grants.reduce((sum, g) => sum + g.level, 0);
