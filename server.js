import express from 'express';
import morgan from 'morgan';
import dotenv from 'dotenv'
import cors from 'cors';
import connectDB from './config/db.js';
import daysheetRoutes from './routes/daysheet.routes.js'
import balenceReportRoutes from './routes/balenceReport.routes.js'

dotenv.config()

const app =  express()
const port= process.env.PORT 


app.use(cors())
app.use(morgan('dev'))
app.use(express.json())
app.use(express.urlencoded({extended:true}))

app.use("/api/daysheets",daysheetRoutes)
app.use("/api/reports",balenceReportRoutes)

app.listen(port,()=>{
    console.log(`Server is running on port ${port}`)
    connectDB()
})