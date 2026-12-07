import { Router } from 'express'
import controller from '../controllers/projects.controller'
import { asyncRoute } from '../utils/errors'

const projectsRoutes = Router()

projectsRoutes.route('/')
    .get(asyncRoute(controller.getAll))
    .post(asyncRoute(controller.create))

projectsRoutes.route('/:project_id')
    .get(asyncRoute(controller.getEntry))
    .patch(asyncRoute(controller.updateEntry))

export default projectsRoutes
