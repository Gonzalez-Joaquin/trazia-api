import { Router } from 'express'
import controller from '../controllers/tasks.controller'
import { asyncRoute } from '../utils/errors'

const tasksRoutes = Router()

tasksRoutes.route('/')
    .get(asyncRoute(controller.getAll))
    .post(asyncRoute(controller.create))

tasksRoutes.route('/:task_id')
    .get(asyncRoute(controller.getEntry))
    .patch(asyncRoute(controller.updateEntry))

export default tasksRoutes
