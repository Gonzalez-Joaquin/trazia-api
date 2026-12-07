import { Router } from 'express'

import controller from '../controllers/default.controller'

const defaultRoutes = Router()

defaultRoutes.route('/')
    .get(controller.getAll)

export default defaultRoutes
