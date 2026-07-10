import express from 'express';
import { body, validationResult } from 'express-validator';
import User from '../models/User.js';
import Complaint from '../models/Complaint.js';
import { authenticate, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

// @route   POST /api/admin/wardens
// @desc    Create a new warden
// @access  Private (Admin)
router.post('/wardens', [
    authenticate,
    requireAdmin,
    body('name').trim().isLength({ min: 2 }).withMessage('Name must be at least 2 characters'),
    body('email').isEmail().withMessage('Please include a valid email'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters')
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ success: false, message: errors.array()[0].msg });
        }

        const { name, email, password } = req.body;

        // Check if user exists
        let user = await User.findOne({ email });
        if (user) {
            return res.status(400).json({ success: false, message: 'User already exists' });
        }

        user = new User({
            name,
            email,
            password,
            role: 'warden'
        });

        await user.save();

        res.status(201).json({
            success: true,
            message: 'Warden created successfully',
            data: {
                warden: {
                    id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role
                }
            }
        });
    } catch (error) {
        console.error('Create warden error:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// @route   GET /api/admin/wardens
// @desc    Get all wardens and their basic stats
// @access  Private (Admin)
router.get('/wardens', authenticate, requireAdmin, async (req, res) => {
    try {
        // Fetch all wardens
        const wardens = await User.find({ role: 'warden' }).select('-password');
        
        // Compute stats for each warden
        const wardensWithStats = await Promise.all(wardens.map(async (warden) => {
            const assignedCount = await Complaint.countDocuments({ assignedTo: warden._id });
            const resolvedCount = await Complaint.countDocuments({ assignedTo: warden._id, status: 'resolved' });
            return {
                _id: warden._id,
                name: warden.name,
                email: warden.email,
                stats: {
                    assigned: assignedCount,
                    resolved: resolvedCount
                }
            };
        }));

        res.json({
            success: true,
            data: { wardens: wardensWithStats }
        });
    } catch (error) {
        console.error('Get wardens error:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

export default router;
