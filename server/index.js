import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
if (fs.existsSync('.env')) process.loadEnvFile('.env')
const { seedAdmin } = await import('./auth.js')
const { api } = await import('./routes.js')
const { resumeRuns } = await import('./engine/pipeline.js')
const { linkOrphanRuns } = await import('./engine/companies.js')
const { mergeDuplicates } = await import('./engine/tidy.js')
const { publicRoutes, startScheduler } = await import('./outreach.js')

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use((_req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); next() })
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: false, limit: '10kb' }))
app.use(publicRoutes)
app.use((await import('./brandfiles.js')).brandPublic)
app.use('/api', api)
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

const dist = path.resolve('web/dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get('*splat', (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}
app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: err.message || 'Server error' })
})

seedAdmin()
linkOrphanRuns()
mergeDuplicates()
resumeRuns()
startScheduler()
const port = Number(process.env.PORT) || 4000
app.listen(port, () => console.log(`API on http://localhost:${port}`))
