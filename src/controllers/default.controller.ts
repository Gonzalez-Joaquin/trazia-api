import { Request, Response } from 'express'

const getAll = async (_req: Request, res: Response) => {
    try {
        return res.json({ message: 'Welcome to Trazia' })
    } catch (err: any) {
        return res.sendStatus(400)
            .json({ message: 'Ups, algo falló', err })
    }
}

export default { getAll }
