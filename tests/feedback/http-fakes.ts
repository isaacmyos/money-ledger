// A request and a response object, enough of Node's for the feedback functions.
import { EventEmitter } from "node:events";
import type { ServerResponse } from "node:http";
import type { Req } from "../../site/feedback/http.ts";
import { jsonObject } from "../support/json.ts";

export interface Sent {
  status: number;
  headers: Record<string, string>;
  json: Record<string, unknown>;
}

class FakeRes extends EventEmitter {
  statusCode = 200;
  headers: Record<string, string> = {};
  body = "";
  setHeader(k: string, v: string) {
    this.headers[k.toLowerCase()] = v;
  }
  end(s?: string) {
    this.body = s ?? "";
  }
}

export function request(body: unknown, headers: Record<string, string> = {}, method = "POST"): Req {
  return {
    method,
    headers: {
      host: "every.example",
      origin: "https://every.example",
      "content-type": "application/json",
      "x-real-ip": "203.0.113.9",
      ...headers,
    },
    body,
    socket: {},
  } as unknown as Req;
}

export async function send(
  handler: (req: Req, res: ServerResponse) => Promise<void>,
  req: Req,
): Promise<Sent> {
  const res = new FakeRes();
  await handler(req, res as unknown as ServerResponse);
  return {
    status: res.statusCode,
    headers: res.headers,
    json: res.body === "" ? {} : jsonObject(res.body, "the reply"),
  };
}
