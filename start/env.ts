/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

const env = await Env.create(new URL('../', import.meta.url), {
  // Node
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.enum([
    'fatal',
    'error',
    'warn',
    'info',
    'debug',
    'trace',
    'silent',
  ] as const),

  // App
  APP_KEY: Env.schema.secret(),
  APP_URL: Env.schema.string({ format: 'url', tld: false }),
  APP_NAME: Env.schema.string(),

  // Session
  SESSION_DRIVER: Env.schema.enum(['cookie', 'memory', 'database'] as const),

  /*
  |----------------------------------------------------------
  | Variables for configuring database connection
  |----------------------------------------------------------
  */
  // The app connects with DB_URL only; the DB_* parts are informational (docker-compose, tooling).
  DB_HOST: Env.schema.string.optional({ format: 'host' }),
  DB_PORT: Env.schema.number.optional(),
  DB_USER: Env.schema.string.optional(),
  DB_PASSWORD: Env.schema.string.optional(),
  DB_DATABASE: Env.schema.string.optional(),
  DB_URL: Env.schema.string(),
  TEST_DB_URL: Env.schema.string.optional(),

  // Multipart upload limit, e.g. `4mb` (see config/bodyparser.ts)
  UPLOAD_MAX_SIZE: Env.schema.string.optional(),

  // Open Router API key
  OPENROUTER_API_KEY: Env.schema.secret(),
  OPENROUTER_BASE_URL: Env.schema.string.optional({ format: 'url', tld: false }),
  OPENROUTER_MODEL: Env.schema.string.optional(),
  OPENROUTER_EMBEDDING_MODEL: Env.schema.string.optional(),
  OPENROUTER_TIMEOUT_MS: Env.schema.number.optional(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the drive package
  |----------------------------------------------------------
  */
  DRIVE_DISK: Env.schema.enum(['s3'] as const),
  S3_ACCESS_KEY_ID: Env.schema.string(),
  S3_SECRET_ACCESS_KEY: Env.schema.string(),
  S3_REGION: Env.schema.string(),
  S3_BUCKET: Env.schema.string(),
  S3_ENDPOINT: Env.schema.string(),

  /*
  |----------------------------------------------------------
  | Variables for configuring @adonisjs/queue
  |----------------------------------------------------------
  */
  QUEUE_DRIVER: Env.schema.enum(['redis', 'sync'] as const),

  REDIS_HOST: Env.schema.string({ format: 'host' }),
  REDIS_PORT: Env.schema.number(),
  REDIS_PASSWORD: Env.schema.secret.optional(),
  REDIS_TLS: Env.schema.boolean.optional(),

  RAG_PIPELINE_VERSION: Env.schema.string(),
  RAG_EMBEDDING_DIMENSIONS: Env.schema.number(),

  GENERATION_FORMAT: Env.schema.enum.optional(['branded', 'legacy'] as const),
  PUBLICATION_LAYOUT: Env.schema.enum.optional(['pilot', 'templates'] as const),
  /** Canvas editor for brochure layouts; off unless `pilot`. */
  CANVAS_EDITOR: Env.schema.enum.optional(['pilot'] as const),
  /** Multi-stage portfolio page generation for the canvas; needs CANVAS_EDITOR=pilot too. */
  CANVAS_GENERATION: Env.schema.enum.optional(['on'] as const),
  /**
   * Illustrative AI-generated pictures for portfolio entries that have no usable source picture.
   * Off unless `on`; needs OPENROUTER_API_KEY. Generated pictures are labelled and never evidence.
   */
  CANVAS_IMAGE_GENERATION: Env.schema.enum.optional(['on'] as const),
  /** OpenRouter image-output model for those pictures; defaults to google/gemini-3.1-flash-image. */
  CANVAS_IMAGE_MODEL: Env.schema.string.optional(),
  /** Model for the portfolio plan; defaults to OPENROUTER_MODEL. */
  CANVAS_PLANNER_MODEL: Env.schema.string.optional(),
  /** Model for canvas page prose; defaults to the planner model. A Sonnet-class model is recommended. */
  CANVAS_WRITER_MODEL: Env.schema.string.optional(),
  /** Model that designs the pages for "Let AI choose"; defaults to the planner model. A model that accepts images sees reference pictures. */
  CANVAS_DESIGN_MODEL: Env.schema.string.optional(),

  // PDF extraction worker (see config/pdf_worker.ts)
  PDF_EXTRACTOR: Env.schema.enum.optional(['pymupdf', 'pdf-parse'] as const),
  PDF_WORKER_PYTHON: Env.schema.string.optional(),
  PDF_WORKER_POOL_SIZE: Env.schema.number.optional(),
  PDF_WORKER_TIMEOUT_MS: Env.schema.number.optional(),
  PDF_WORKER_MAX_REQUESTS: Env.schema.number.optional(),
  PDF_WORKER_THREADS: Env.schema.number.optional(),

  // Contextual chunking (see config/contextualization.ts)
  CONTEXTUALIZER: Env.schema.enum.optional(['off', 'ollama', 'openrouter'] as const),
  CONTEXTUALIZER_MODEL: Env.schema.string.optional(),
  CONTEXTUALIZER_BASE_URL: Env.schema.string.optional({ format: 'url', tld: false }),

  // Embedding provider (see config/embeddings.ts)
  EMBEDDING_PROVIDER: Env.schema.enum.optional(['ollama', 'openrouter'] as const),
  EMBEDDING_BASE_URL: Env.schema.string.optional({ format: 'url', tld: false }),
  EMBEDDING_MODEL: Env.schema.string.optional(),
  EMBEDDING_API_KEY: Env.schema.secret.optional(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the mail package
  |----------------------------------------------------------
  */
  // smtp needs SMTP_HOST + SMTP_PORT; resend (HTTPS API) needs RESEND_API_KEY. Use resend where
  // outbound SMTP is blocked (Railway Free/Trial/Hobby plans).
  MAIL_MAILER: Env.schema.enum(['smtp', 'resend'] as const),
  MAIL_FROM_NAME: Env.schema.string(),
  MAIL_FROM_ADDRESS: Env.schema.string(),
  RESEND_API_KEY: Env.schema.secret.optional(),
  SMTP_HOST: Env.schema.string.optional(),
  SMTP_PORT: Env.schema.number.optional(),
  SMTP_SECURE: Env.schema.boolean.optional(),
  SMTP_USERNAME: Env.schema.string.optional(),
  SMTP_PASSWORD: Env.schema.secret.optional(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the limiter package
  |----------------------------------------------------------
  */
  CSP_ENFORCE: Env.schema.boolean.optional(), // false = Content-Security-Policy-Report-Only
  TRUST_PROXY: Env.schema.boolean.optional(), // production only; default true
  LIMITER_STORE: Env.schema.enum.optional(['redis', 'memory'] as const),
  // Throttle limits; each has a default in start/limiter.ts.
  LOGIN_RATE_LIMIT: Env.schema.number.optional(), // per IP+email, per 15 min
  LOGIN_IP_RATE_LIMIT: Env.schema.number.optional(), // per IP, per 15 min
  SIGNUP_RATE_LIMIT: Env.schema.number.optional(), // per IP, per hour
  PASSWORD_RESET_RATE_LIMIT: Env.schema.number.optional(), // per IP+email, per hour
  AI_RATE_LIMIT: Env.schema.number.optional(), // per user, per hour
  RENDER_RATE_LIMIT: Env.schema.number.optional(), // per user, per 10 min
})

// A per-process session store logs users out across serverless instances and restarts.
if (env.get('NODE_ENV') === 'production' && env.get('SESSION_DRIVER') === 'memory') {
  throw new Error('SESSION_DRIVER=memory is not allowed when NODE_ENV=production')
}

if (env.get('MAIL_MAILER') === 'smtp' && (!env.get('SMTP_HOST') || !env.get('SMTP_PORT'))) {
  throw new Error('MAIL_MAILER=smtp requires SMTP_HOST and SMTP_PORT')
}
if (env.get('MAIL_MAILER') === 'resend' && !env.get('RESEND_API_KEY')?.release()) {
  throw new Error('MAIL_MAILER=resend requires RESEND_API_KEY')
}

export default env
