const express = require('express')
const expressEjsLayouts = require('express-ejs-layouts')
const app = express()
const indexRouter = require(`./routes/index`)
require('dotenv').config();
//const PORT = process.env.PORT || 5000
//const hostName = process.env.hostName
const PORT = 3000;
const hostName = '0.0.0.0';

app.use(express.urlencoded({extended: true}));

app.set('view engine', 'ejs')
app.set('views', __dirname + '/views')
app.set('layout', 'layouts/layout')
app.use(expressEjsLayouts)
app.use(express.static('public'))
app.use('/', indexRouter)

app.listen(PORT, hostName, () => {
    console.log(`Server is actively running on host ${hostName} port ${PORT}`);
});