const express = require('express')
const expressEjsLayouts = require('express-ejs-layouts')
const db = require('./models/db')
const app = express()
const indexRouter = require(`./routes/index`)
require('dotenv').config();
const PORT = process.env.PORT || 3000;
const hostName = process.env.hostName || '0.0.0.0';

// --- Database connection --------------------------------------------
// models/db.js reads DB_* from .env and builds the ONE shared TinyPG
// connection used by server.js AND every model file.
// Our TinyPG connector needs NO installed packages, so this works fully offline.

app.use(express.urlencoded({ extended: true }));   // reads normal HTML forms
app.use(express.json());                           // reads JSON sent by fetch()

app.set('view engine', 'ejs')
app.set('views', __dirname + '/views')
app.set('layout', 'layouts/layout')
app.use(expressEjsLayouts)
app.use(express.static('public'))

// Pass the database connection to every route via app.locals.
app.locals.db = db
app.use('/', indexRouter)

// ----------------------------------------------------------------------
// Start the server only AFTER the database is connected.
// The route files create the tables they need on first run (see init()).
// ----------------------------------------------------------------------
db.connect()
    .then(async () => {
        console.log(`Connected to PostgreSQL database "${db.database}"`);
        await indexRouter.init(db);
        app.listen(PORT, hostName, () => {
            console.log(`Server is actively running on host ${hostName} port ${PORT}`);
        });
    })
    .catch(err => {
        console.error('Failed to connect to the database:');
        console.error(err.message);
        console.error('Check that PostgreSQL is running and .env has the right password.');
        process.exit(1);
    });
