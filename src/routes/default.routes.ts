import { Router } from 'express'

import controller from '../controllers/default.controller'

const defaultRoutes = Router()

defaultRoutes.route('/')
    .get(controller.getBasic)

defaultRoutes.route('/health')
    .get(controller.getHealth)

export default defaultRoutes
