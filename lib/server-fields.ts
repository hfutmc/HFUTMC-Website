import { isIPv6 } from "node:net";
import { SERVER_STATUS_LABEL, SERVER_TYPE_LABEL, type ServerItem } from "@/types";
import { sanitizeText } from "./sanitize";

const owns = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

export function readServerChanges(raw: unknown, creating: boolean) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "服务器数据格式不正确" } as const;
  const input = raw as Record<string, unknown>;
  const data: Partial<Omit<ServerItem, "id">> = {};
  if (creating || owns(input, "name")) {
    const name = sanitizeText(input.name, 100);
    if (!name) return { error: "服务器名称不能为空" } as const;
    data.name = name;
  }
  if (creating || owns(input, "type")) {
    if (typeof input.type !== "string" || !owns(SERVER_TYPE_LABEL, input.type)) return { error: "请选择有效的服务器类型" } as const;
    data.type = input.type as ServerItem["type"];
  }
  if (owns(input, "status")) {
    if (typeof input.status !== "string" || !owns(SERVER_STATUS_LABEL, input.status)) return { error: "请选择有效的展示状态" } as const;
    data.status = input.status as ServerItem["status"];
  }
  for (const key of ["address", "description", "version", "image_url"] as const) {
    if (!owns(input, key)) continue;
    const value = input[key];
    if (typeof value !== "string") return { error: "服务器文字字段格式不正确" } as const;
    data[key] = sanitizeText(value, key === "address" ? 300 : key === "version" ? 100 : 2000);
  }
  if (data.address) {
    const parts = data.address.match(/^([a-z\d.-]+|\[[a-f\d:]+\])(?::(\d{1,5}))?$/i);
    const host = parts?.[1] ?? "";
    const validHost = host.startsWith("[")
      ? isIPv6(host.slice(1, -1))
      : host.length <= 253 && host.replace(/\.$/, "").split(".").every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label));
    if (!validHost) return { error: "服务器地址请填写域名或 IP，可附加端口" } as const;
    const port = Number(parts?.[2] ?? 25565);
    if (port < 1 || port > 65535) return { error: "端口必须在 1–65535 之间" } as const;
  }
  if (data.image_url && !/^(?:https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/i.test(data.image_url)) return { error: "封面请填写 HTTP(S) 链接或站内路径" } as const;
  for (const key of ["max_players", "online_count", "sort_order"] as const) {
    if (!owns(input, key)) continue;
    const value = input[key];
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value > 100000 || value < (key === "sort_order" ? -100000 : 0)) {
      return { error: "人数和排序值必须是有效整数" } as const;
    }
    data[key] = value;
  }
  return { data } as const;
}
