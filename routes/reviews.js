const express = require('express');
const router = express.Router();
const Review = require('../models/Review'); // Keep for type reference if needed, but not saving
const { syncReviewToSheet, getReviewsFromSheet } = require('../config/sheets');

// Simple cache for reviews to avoid hitting Google Sheets API too hard
let cachedReviews = [];
let lastFetchTime = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

// Get all reviews
router.get('/', async (req, res) => {
    try {
        const now = Date.now();
        if (now - lastFetchTime > CACHE_DURATION || cachedReviews.length === 0) {
            console.log('[Reviews] Fetching fresh reviews from Google Sheets...');
            const freshReviews = await getReviewsFromSheet();
            cachedReviews = freshReviews.sort((a, b) => b.timestamp - a.timestamp);
            lastFetchTime = now;
        }
        res.json(cachedReviews);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Add a review
router.post('/', async (req, res) => {
    try {
        const reviewData = {
            _id: new (require('mongoose').Types.ObjectId)(),
            name: req.body.name,
            text: req.body.text,
            rating: req.body.rating,
            timestamp: new Date()
        };

        // Sync to Google Sheets ONLY (In background)
        syncReviewToSheet(reviewData).catch(err => console.error('[Review Sheets Sync Error]', err));

        // Update local cache immediately so the user sees their review
        cachedReviews.unshift({
            id: reviewData._id.toString(),
            timestamp: reviewData.timestamp,
            name: reviewData.name,
            rating: reviewData.rating,
            text: reviewData.text
        });

        res.status(201).json(reviewData);
    } catch (err) {
        console.error('Failed to post review:', err);
        res.status(400).json({ message: err.message });
    }
});

module.exports = router;
