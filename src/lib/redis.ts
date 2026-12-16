import IORedis from "ioredis";

const globalForRedis = globalThis as unknown as {
  redis: IORedis | undefined;
};

export function createRedisConnection() {
  const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
  return new IORedis(redisUrl, {
    maxRetriesPerRequest: null,
  });
}

export const redis = globalForRedis.redis ?? createRedisConnection();

if (process.env.NODE_ENV !== "production") {
  globalForRedis.redis = redis;
}
