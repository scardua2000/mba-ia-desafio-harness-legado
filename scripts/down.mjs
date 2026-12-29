import { compose, control, readState, sleep } from './common.mjs'

async function main() {
  const state = readState()
  if (!state) {
    console.log('Cópia já está parada.')
    return
  }
  const running = await control(state, 'status')
  if (running) {
    await control(state, 'stop')
    for (let attempt = 0; attempt < 50; attempt++) {
      if (!(await control(state, 'status'))) break
      await sleep(200)
    }
    if (await control(state, 'status')) throw new Error('Supervisor não encerrou; nenhum processo de terceiros foi encerrado.')
  }
  compose(['down'], state)
  console.log('Cópia parada; dados preservados.')
}
main().catch(error => { console.error(`Falha ao derrubar: ${error.message}`); process.exitCode = 1 })
