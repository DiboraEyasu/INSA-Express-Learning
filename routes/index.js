const express = require('express')
const router = express.Router()
const users = require('../models/users')
const progress = require('../models/progress')

/** Called once by server.js after the database connects. Creates the tables. */
async function init(db) {
    await users.init(db)
    await progress.init(db)
}

// --- tiny cookie "session" ------------------------------------------
// Remembers who is logged in by storing the user id in a cookie.
// (In a real app you would use express-session + secure hashing, but
//  this keeps the learning app dependency-free.)
function getLoggedInUserId(req) {
    const header = req.headers.cookie || ''
    const match = header.match(/(?:^|;\s*)grow_user=(\d+)/)
    return match ? Number(match[1]) : null
}

// --- pages -----------------------------------------------------------

router.get('/', (req, res) => {
    res.render('index');
});

router.get('/discover', async (req, res) => {
    try {
        const people = await progress.getProgress(50)
        res.render('discover', { people });
    } catch (err) {
        res.status(500).send('Could not load progress: ' + err.message)
    }
});

router.get('/login', (req, res) => {
    res.render('login', { error: null });
});

router.get('/signup', (req, res) => {
    res.render('signup', { error: null });
});

router.get('/share', (req, res) => {
    res.render('share');
});

// --- signup / login (form posts) --------------------------------------

router.post('/signup', async (req, res) => {
    const { name, email, password } = req.body
    if (!name || !email || !password) {
        return res.status(400).render('signup', { error: 'All fields are required.' })
    }
    if (String(password).length < 8) {
        return res.status(400).render('signup', { error: 'Password must be at least 8 characters.' })
    }
    try {
        const existing = await users.findUserByEmail(email)
        if (existing) {
            return res.status(400).render('signup', { error: 'An account with that email already exists.' })
        }
        const user = await users.createUser(name, email, password)
        res.cookie('grow_user', user.id, { httpOnly: true, sameSite: 'lax' })
        res.redirect('/discover')
    } catch (err) {
        res.status(500).render('signup', { error: 'Signup failed: ' + err.message })
    }
});

router.post('/login', async (req, res) => {
    const { email, password } = req.body
    if (!email || !password) {
        return res.status(400).render('login', { error: 'Email and password are required.' })
    }
    try {
        const user = await users.checkCredentials(email, password)
        if (!user) {
            return res.status(401).render('login', { error: 'Wrong email or password.' })
        }
        res.cookie('grow_user', user.id, { httpOnly: true, sameSite: 'lax' })
        res.redirect('/discover')
    } catch (err) {
        res.status(500).render('login', { error: 'Login failed: ' + err.message })
    }
});

// --- progress (both entry points write to the SAME table) ------------

// 1) The check-in modal on the homepage calls this with fetch() + JSON.
router.post('/api/progress', async (req, res) => {
    const text = String(req.body.text || '').trim()
    if (!text) {
        return res.status(400).json({ error: 'Write something before saving.' })
    }
    try {
        const userId = getLoggedInUserId(req)
        const entry = await progress.addProgress({
            userId,
            text,
            talent: req.body.talent || null
        })
        res.json({ success: true, progress: entry })
    } catch (err) {
        res.status(500).json({ error: err.message })
    }
});

// 2) The /share form posts here as a normal form submit.
router.post('/share', async (req, res) => {
    const text = String(req.body.progress || '').trim()
    if (!text) {
        return res.status(400).send('Please write something before saving.')
    }
    try {
        const userId = getLoggedInUserId(req)
        await progress.addProgress({ userId, text })
        res.redirect('/discover')
    } catch (err) {
        res.status(500).send('Could not save progress: ' + err.message)
    }
});

// --- logout -----------------------------------------------------------

router.get('/logout', (req, res) => {
    res.clearCookie('grow_user')
    res.redirect('/')
})

module.exports = router
module.exports.init = init
