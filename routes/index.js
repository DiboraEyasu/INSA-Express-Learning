const express = require('express')
const router = express.Router()
const people = [
    {
        name: 'Merry',
        talent: 'Singing, Crocheting, String Arts',
        progress: 'Bought a crochet machine' 
    },
    {
        name: 'Betty',
        talent: 'Drawing, Designing',
        progress: 'Designed a beautiful website' 
    },
    {
        name: 'Happy',
        talent: 'Singing, Pitching, Leadership, Content Creating',
        progress: 'Posted a short video on choosing department' 
    },
    {
        name: 'Nehas',
        talent: 'Singing, Cooking',
        progress: 'Played guitar for an hour' 
    },
    {
        name: 'Tizo',
        talent: 'Singing, Training',
        progress: 'Wrote a song' 
    },
    {
        name: 'Dibora',
        talent: 'Acting',
        progress: 'Finished my first monologue.'
    },
    {
        name: 'Gugu',
        talent: 'Singing, Crocheting, Leadership',
        progress: 'Bought a crochet machine' 
    },
    {
        name: 'Tedi Dadi',
        talent: 'Football, Video Editing',
        progress: 'Edited Gugus song' 
    },
    {
        name: 'Yabi',
        talent: 'Singing, Keyboardist',
        progress: 'Played key board for Gugu' 
    }
]

router.get('/', (req, res) => {
    res.render('index');
});

router.get('/discover', (req, res) => {
    res.render('discover', {people: people});
});

router.get('/login', (req, res) => {
    res.render('login');
});

router.get('/signup', (req, res) => {
    res.render('signup');
});

router.get('/share', (req, res) => {
    res.render('share');                
});

router.post('/share', (req, res) => {
    console.log(req.body);
    res.send('Progress Achieved');
});

module.exports = router


