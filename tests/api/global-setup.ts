import type { TestProject } from "vitest/node";

/** Uses TEST_MONGODB_URI if set (CI does this); otherwise downloads and starts a real mongod once. */
export default async function setup(project: TestProject) {
  if (process.env.TEST_MONGODB_URI) {
    project.provide("mongoUri", process.env.TEST_MONGODB_URI);
    return;
  }
  const { MongoMemoryServer } = await import("mongodb-memory-server-core");
  const server = await MongoMemoryServer.create();
  project.provide("mongoUri", server.getUri("invoice_test"));
  return () => server.stop();
}

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
