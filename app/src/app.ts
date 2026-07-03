import express from 'express';
import dotenv from 'dotenv';
import indexRoutes from './routes';

dotenv.config();

const app = express();

app.use(express.json());

app.get("/health", (_req: express.Request, res: express.Response) => {
  res.status(200).json({
    status: "ok",
    service: "express-ts-app"
  });
});

app.use('/', indexRoutes);

export default app;