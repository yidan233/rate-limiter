export const config = {
  port: parseInt(process.env.PORT ?? '3001', 10),
  mysql: {
    host:     process.env.MYSQL_HOST     ?? 'localhost',
    port:     parseInt(process.env.MYSQL_PORT ?? '3306', 10),
    user:     process.env.MYSQL_USER     ?? 'ratelimiter',
    password: process.env.MYSQL_PASSWORD ?? 'password',
    database: process.env.MYSQL_DATABASE ?? 'ratelimiter',
  },
  redis: {
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  },
};
