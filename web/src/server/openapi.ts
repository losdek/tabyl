import { z } from "zod";
import { PHOTO_WIDTHS } from "@/domain/photo-sizes";
import { operations, requestSchemas, responseSchemas, type Operation } from "./api-contract";

const bearerAuth = { bearerAuth: [] };
const sessionCookie = { sessionCookie: [] };
const auth = [bearerAuth, sessionCookie];
const componentUri = (id: string) => `#/components/schemas/${id}`;
const schemaRef = (id: string) => ({ $ref: componentUri(id) });

function generateSchemas(schemas: Record<string, z.ZodType>, io: "input" | "output") {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(schemas)) registry.add(schema, { id });
  const generated = z.toJSONSchema(registry, { io, uri: componentUri }).schemas;
  for (const schema of Object.values(generated)) {
    delete schema.$schema;
    delete schema.$id;
  }
  return generated;
}

const json = (name: keyof typeof responseSchemas) => ({ "application/json": { schema: schemaRef(name) } });
const pathParam = (name: string, schema: object = { type: "string" }) => ({ name, in: "path", required: true, schema });
const errorDescription: Record<number, string> = {
  400: "Missing or malformed request body",
  401: "Authentication required",
  403: "Access denied",
  404: "Resource unavailable",
  422: "Validation or domain error",
  429: "Too many attempts",
  500: "Internal error",
};
const error = (status: number) => ({ description: errorDescription[status], content: json("ErrorResponse") });

function generateOperation(pattern: string, operation: Operation) {
  const parameters = pattern.split("/").filter((segment) => segment.startsWith(":")).map((segment) => pathParam(segment.slice(1)));
  const searchParams = Object.entries(operation.query ?? {}).map(([name, type]) => {
    const schema = z.toJSONSchema(type, { io: "input" });
    delete schema.$schema;
    return { name, in: "query", schema };
  });
  const errorCodes = [...(operation.errors ?? []), 500];
  if (operation.auth === "required") errorCodes.push(401);
  return {
    operationId: operation.id,
    description: operation.description,
    security: operation.auth === "required" ? auth
      : operation.auth === "optional" ? [{}, ...auth]
      : operation.auth === "bearer" ? [{}, bearerAuth] : undefined,
    parameters: [...parameters, ...searchParams],
    requestBody: operation.body ? {
      required: true,
      content: { "application/json": { schema: schemaRef(operation.body) } },
    } : undefined,
    responses: {
      [operation.status ?? 200]: {
        description: operation.status === 201 ? "Created" : "OK",
        content: json(operation.response),
      },
      ...Object.fromEntries(errorCodes.map((code) => [code, error(code)])),
    },
  };
}

export function generateOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [key, operation] of Object.entries<Operation>(operations)) {
    const [method, pattern] = key.split(" ");
    const path = `/api/v1/${pattern.replace(/:(\w+)/g, "{$1}")}`;
    (paths[path] ??= {})[method.toLowerCase()] = generateOperation(pattern, operation);
  }
  paths["/api/upload"] = {
    post: {
      operationId: "uploadPhoto",
      security: auth,
      requestBody: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object",
              required: ["file"],
              properties: { file: { type: "string", format: "binary" } },
            },
          },
        },
      },
      responses: {
        200: { description: "Photo uploaded", content: json("Photo") },
        400: error(400), 401: error(401), 422: error(422), 500: error(500),
      },
    },
  };
  paths["/api/chat/{id}/stream"] = {
    get: {
      operationId: "streamChat",
      security: auth,
      parameters: [pathParam("id")],
      responses: {
        200: {
          description: "Server-sent events with JSON data entries of type hello, message or read.",
          content: { "text/event-stream": { schema: { type: "string" } } },
        },
        403: { description: "Authentication or conversation membership required" },
      },
    },
  };
  paths["/media/p/{id}/{file}"] = {
    get: {
      operationId: "getPhoto",
      parameters: [
        pathParam("id"),
        pathParam("file", { type: "string", pattern: `^(${PHOTO_WIDTHS.join("|")})\\.(webp|avif)$` }),
      ],
      responses: {
        200: {
          description: "Photo rendition",
          content: { "image/avif": {}, "image/webp": {} },
        },
        404: { description: "Photo rendition not found" },
      },
    },
  };
  return {
    openapi: "3.1.2",
    info: { title: "Tabyl API", version: "1.0.0" },
    servers: [{ url: "/" }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer" },
        sessionCookie: { type: "apiKey", in: "cookie", name: "tabyl_s" },
      },
      schemas: { ...generateSchemas(responseSchemas, "output"), ...generateSchemas(requestSchemas, "input") },
    },
  };
}
