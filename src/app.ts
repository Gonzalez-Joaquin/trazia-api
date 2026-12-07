import express, { Application } from 'express'
import morgan from 'morgan'

import defaultRoutes from './routes/default.routes'
import projectsRoutes from './routes/projects.routes'
import tasksRoutes from './routes/tasks.routes'
import { authenticate, errorHandler, ApiError } from './utils/errors'
import { config } from './config'

class App {
    private App: Application

    constructor(private PORT?: number | string) {
        this.App = express()
        this.Settings()
        this.MiddleWares()
        this.Routes()
    }

    Settings() {
        this.App.set('port', this.PORT ?? config.port)
        this.App.disable('x-powered-by')
    }

    MiddleWares() {
        this.App.use(morgan('dev'))
        this.App.use('/api/v1', authenticate)
        this.App.use(express.json({ limit: '2mb' }))
    }

    Routes() {
        this.App.use('/', defaultRoutes)
        this.App.use('/api/v1/projects', projectsRoutes)
        this.App.use('/api/v1/tasks', tasksRoutes)
        this.App.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Resource not found')))
        this.App.use(errorHandler)
    }

    async Listen() {
        return new Promise<import('http').Server>((resolve, reject) => {
            const server = this.App.listen(this.App.get('port'), () => {
                console.log('Server running in Port', this.App.get('port'))
                resolve(server)
            })
            server.once('error', reject)
        })
    }
}

export default App
