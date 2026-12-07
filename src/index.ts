import App from './app'
import pool from './db/database'

const Main = async () => {
    const Application = new App()

    const server = await Application.Listen()
    const shutdown = () => {
        server.close(() => {
            pool.end()
                .catch(() => {
                    process.exitCode = 1
                })
        })
    }
    process.once('SIGTERM', shutdown)
    process.once('SIGINT', shutdown)
}

Main()
    .catch(() => {
        console.error('Failed to start API')
        process.exitCode = 1
    })
