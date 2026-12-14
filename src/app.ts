import express, { Application } from 'express'

import { errorHandler, ApiError, asyncRoute } from './utils/errors'
import { properties } from './config'
import { requestLogger, captureRequestBody } from './utils/logger'
import { authenticateWorkspace } from './utils/workspace-auth'

import projectsRoutes from './routes/projects.routes'
import defaultRoutes from './routes/default.routes'
import tasksRoutes from './routes/tasks.routes'

class App {
    private App: Application

    constructor(private PORT?: number | string) {
        this.App = express()
        this.Settings()
        this.MiddleWares()
        this.Routes()
    }

    Settings() {
        this.App.set('port', this.PORT ?? properties.port)
        this.App.disable('x-powered-by')
    }

    MiddleWares() {
        this.App.use(requestLogger)
        this.App.use(
            ['/projects', '/tasks'],
            asyncRoute(async (req, res, next) => {
                await authenticateWorkspace(req, res)
                next()
            })
        )
        this.App.use(express.json({ limit: '2mb' }))
        this.App.use(captureRequestBody)
    }

    Routes() {
        this.App.use('/', defaultRoutes)
        this.App.use('/tasks', tasksRoutes)
        this.App.use('/projects', projectsRoutes)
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
