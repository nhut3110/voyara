import "server-only";
import { lookup } from "node:dns/promises";
import { Agent, fetch as secureFetch } from "undici";
import ipaddr from "ipaddr.js";
import {
  validateCustomProviderBaseUrl,
  isLocalDevelopmentProvider,
} from "./provider-url";

export function isPublicProviderAddress(address: string) {
  try {
    const ip = ipaddr.process(address);
    return ip.range() === "unicast";
  } catch {
    return false;
  }
}
/** DNS resolution is checked once and pinned to the actual connection; redirects are never followed. */
export async function fetchAiProvider(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const parsed = new URL(url);
  const suffix = ["/chat/completions", "/models"].find((path) =>
    parsed.pathname.endsWith(path),
  );
  if (!suffix) throw new Error("AI_ENDPOINT_NOT_ALLOWED");
  const base = url.slice(0, -suffix.length);
  validateCustomProviderBaseUrl(base, []);
  const local = isLocalDevelopmentProvider(base);
  let dnsTimer: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    lookup(parsed.hostname, { all: true, verbatim: true }),
    new Promise<never>((_, reject) => {
      dnsTimer = setTimeout(() => reject(new Error("AI_DNS_TIMEOUT")), 5000);
    }),
  ]).finally(() => clearTimeout(dnsTimer));
  if (
    !addresses.length ||
    addresses.some((item) =>
      local
        ? !["127.0.0.1", "::1"].includes(item.address)
        : !isPublicProviderAddress(item.address),
    )
  )
    throw new Error("AI_ENDPOINT_NOT_ALLOWED");
  const target = addresses.find((item) => item.family === 4) ?? addresses[0]!;
  const dispatcher = new Agent({
    connect: {
      lookup: (_host, options, callback) => {
        if (options.all)
          callback(null, [{ address: target.address, family: target.family }]);
        else callback(null, target.address, target.family);
      },
    },
  });
  try {
    const response = await secureFetch(url, {
      method: init.method,
      headers: init.headers as Record<string, string>,
      body: init.body as string | undefined,
      signal: init.signal,
      redirect: "manual",
      dispatcher,
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new Error("AI_REDIRECT_FORBIDDEN");
    }
    if (response.status >= 400) {
      await response.body?.cancel();
      void dispatcher.close();
      return new Response(null, {
        status: response.status,
        headers: Object.fromEntries(response.headers),
      });
    }
    const reader = response.body?.getReader();
    const body = reader
      ? new ReadableStream<Uint8Array>({
          async pull(controller) {
            try {
              const next = await reader.read();
              if (next.done) {
                controller.close();
                void dispatcher.close();
              } else controller.enqueue(next.value);
            } catch (error) {
              controller.error(error);
              void dispatcher.destroy();
            }
          },
          async cancel(reason) {
            await reader.cancel(reason);
            void dispatcher.destroy();
          },
        })
      : null;
    if (!body) void dispatcher.close();
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers),
    });
  } catch (error) {
    void dispatcher.destroy();
    throw error;
  }
}
