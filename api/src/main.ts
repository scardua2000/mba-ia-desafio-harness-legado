import { app } from './http/app'
import { runtime } from './config/runtime'
import { log } from './logger'

const port = Number(runtime.port)

app.listen(port, () => {
  log(`API rodando em http://localhost:${port}`)
})
