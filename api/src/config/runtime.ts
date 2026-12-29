export const runtime = {
  get databaseUrl() { return process.env.DATABASE_URL },
  get port() { return process.env.PORT || '4000' },
  get frontPort() { return process.env.FRONT_PORT },
  get jwtSecret() { return process.env.JWT_SECRET || 'dev-secret' },
  get uploadDir() { return process.env.UPLOAD_DIR || '/tmp/balcao/uploads' },
  get aiMode() { return process.env.AI_MODE },
  get openaiKey() { return process.env.OPENAI_API_KEY },
  get triageInterval() { return Number(process.env.TRIAGE_INTERVAL_MS || 2000) },
}
