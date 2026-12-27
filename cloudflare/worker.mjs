import handler from 'vinext/server/fetch-handler'

export default {
  fetch(request, env, ctx) {
    return handler.fetch(request, env, ctx)
  },
  async scheduled(_event, env, ctx) {
    if (!env.SITE_URL || !env.CRON_SECRET)
      throw Error('Maintenance is not configured')
    const request = new Request(new URL('/api/maintenance', env.SITE_URL), {
      headers: { Authorization: 'Bearer ' + env.CRON_SECRET },
    })
    const response = await handler.fetch(request, env, ctx)
    if (
      !response.ok ||
      !response.headers.get('content-type')?.includes('application/json')
    )
      throw Error('Maintenance failed: ' + response.status)
  },
}
