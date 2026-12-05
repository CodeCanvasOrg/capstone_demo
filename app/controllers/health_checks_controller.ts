import app from '@adonisjs/core/services/app'
import { HealthChecks, MemoryHeapCheck } from '@adonisjs/core/health'
import { DbCheck } from '@adonisjs/lucid/database'
import { RedisCheck } from '@adonisjs/redis'
import db from '@adonisjs/lucid/services/db'
import redis from '@adonisjs/redis/services/main'
import type { HttpContext } from '@adonisjs/core/http'

// DiskSpaceCheck is left out on purpose: Vercel's filesystem is read-only.
let checks: HealthChecks | undefined
function healthChecks() {
  checks ??= new HealthChecks().register([
    new MemoryHeapCheck(),
    new DbCheck(db.connection()),
    new RedisCheck(redis.connection()),
  ])
  return checks
}

export default class HealthChecksController {
  /** Liveness: the process answers. Touches no dependency, so it is safe for platform probes. */
  async live({ response }: HttpContext) {
    return response.ok({ status: 'ok' })
  }

  /** Readiness: database and Redis answer. Production only exposes the overall status. */
  async ready({ response }: HttpContext) {
    const report = await healthChecks().run()
    const status = report.isHealthy ? 'ok' : 'unavailable'
    const code = report.isHealthy ? 200 : 503
    if (app.inProduction) return response.status(code).send({ status })
    return response.status(code).send(report)
  }
}
