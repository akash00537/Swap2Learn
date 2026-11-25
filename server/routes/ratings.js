const express = require('express');
const { pool } = require('../config/db');
const auth = require('../middleware/auth');
const router = express.Router();

router.post('/', auth, async (_req, res) => {
  res.status(410).json({ error: 'Ratings are collected with structured feedback after a completed session' });
});

module.exports = router;
