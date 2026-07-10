import express from 'express';
import { body, validationResult } from 'express-validator';
import Complaint from '../models/Complaint.js';
import { authenticate, requireStudent, requireAdmin, requireWarden, requireAdminOrWarden } from '../middleware/authMiddleware.js';

const router = express.Router();

// ============================================
// STUDENT ROUTES
// ============================================

// @route   POST /api/complaints
// @desc    Create a new complaint
// @access  Private (Student)
router.post('/', [
    authenticate,
    requireStudent,
    body('title').trim().isLength({ min: 5, max: 200 }).withMessage('Title must be between 5 and 200 characters'),
    body('description').trim().isLength({ min: 10, max: 2000 }).withMessage('Description must be between 10 and 2000 characters'),
    body('category').isIn(['maintenance', 'food', 'cleanliness', 'security', 'electricity', 'water', 'internet', 'other']).withMessage('Invalid category'),
    body('priority').optional().isIn(['low', 'medium', 'high']).withMessage('Priority must be low, medium, or high')
], async (req, res) => {
    try {
        // Check validation errors
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                success: false,
                message: errors.array()[0].msg
            });
        }

        const { title, description, category, priority } = req.body;

        // Create complaint
        const complaint = await Complaint.create({
            student: req.user.userId,
            title,
            description,
            category,
            priority: priority || 'medium',
            statusHistory: [{
                status: 'pending',
                updatedAt: new Date(),
                note: 'Complaint submitted'
            }]
        });

        // Populate student details
        await complaint.populate('student', 'name email studentId hostelBlock roomNumber');

        res.status(201).json({
            success: true,
            message: 'Complaint submitted successfully',
            data: { complaint }
        });
    } catch (error) {
        console.error('Create complaint error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to submit complaint. Please try again.'
        });
    }
});

// @route   GET /api/complaints/my-complaints
// @desc    Get all complaints of logged-in student
// @access  Private (Student)
router.get('/my-complaints', authenticate, requireStudent, async (req, res) => {
    try {
        const { status, category, sort } = req.query;

        // Build query
        const query = { student: req.user.userId };

        if (status) query.status = status;
        if (category) query.category = category;

        // Sort options
        let sortOption = { createdAt: -1 }; // Default: newest first
        if (sort === 'oldest') sortOption = { createdAt: 1 };
        if (sort === 'priority') sortOption = { priority: -1, createdAt: -1 };

        const complaints = await Complaint.find(query)
            .sort(sortOption)
            .populate('student', 'name email studentId');

        // Get statistics
        const stats = {
            total: await Complaint.countDocuments({ student: req.user.userId }),
            pending: await Complaint.countDocuments({ student: req.user.userId, status: 'pending' }),
            inProgress: await Complaint.countDocuments({ student: req.user.userId, status: 'in-progress' }),
            resolved: await Complaint.countDocuments({ student: req.user.userId, status: 'resolved' }),
            rejected: await Complaint.countDocuments({ student: req.user.userId, status: 'rejected' })
        };

        res.json({
            success: true,
            data: {
                complaints,
                stats
            }
        });
    } catch (error) {
        console.error('Get my complaints error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch complaints'
        });
    }
});

// @route   GET /api/complaints/:id
// @desc    Get single complaint details
// @access  Private (Student or Admin)
router.get('/:id', authenticate, async (req, res) => {
    try {
        const complaint = await Complaint.findById(req.params.id)
            .populate('student', 'name email studentId hostelBlock roomNumber')
            .populate('statusHistory.updatedBy', 'name email role');

        if (!complaint) {
            return res.status(404).json({
                success: false,
                message: 'Complaint not found'
            });
        }

        // Check if student is accessing their own complaint or if user is admin
        if (req.user.role === 'student' && complaint.student._id.toString() !== req.user.userId) {
            return res.status(403).json({
                success: false,
                message: 'Access denied'
            });
        }

        res.json({
            success: true,
            data: { complaint }
        });
    } catch (error) {
        console.error('Get complaint error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch complaint details'
        });
    }
});

// ============================================
// WARDEN ROUTES
// ============================================

// @route   GET /api/complaints/warden/assignments
// @desc    Get all complaints assigned to logged-in warden
// @access  Private (Warden)
router.get('/warden/assignments', authenticate, requireWarden, async (req, res) => {
    try {
        const { status, priority, sort } = req.query;

        // Build query
        const query = { assignedTo: req.user.userId };

        if (status) query.status = status;
        if (priority) query.priority = priority;

        // Sort options
        let sortOption = { createdAt: -1 };
        if (sort === 'oldest') sortOption = { createdAt: 1 };
        if (sort === 'priority') sortOption = { priority: -1, createdAt: -1 };

        const complaints = await Complaint.find(query)
            .sort(sortOption)
            .populate('student', 'name email studentId hostelBlock roomNumber');

        // Get stat summary
        const stats = {
            totalAssigned: await Complaint.countDocuments({ assignedTo: req.user.userId }),
            pending: await Complaint.countDocuments({ assignedTo: req.user.userId, status: 'pending' }),
            inProgress: await Complaint.countDocuments({ assignedTo: req.user.userId, status: 'in-progress' }),
            resolved: await Complaint.countDocuments({ assignedTo: req.user.userId, status: 'resolved' })
        };

        res.json({
            success: true,
            data: {
                complaints,
                stats
            }
        });
    } catch (error) {
        console.error('Get warden assignments error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch assignments'
        });
    }
});

// ============================================
// ADMIN ROUTES
// ============================================

// @route   GET /api/complaints/admin/all
// @desc    Get all complaints (with filters)
// @access  Private (Admin)
router.get('/admin/all', authenticate, requireAdmin, async (req, res) => {
    try {
        const { status, category, priority, search, sort, page = 1, limit = 20 } = req.query;

        // Build query
        const query = {};

        if (status) query.status = status;
        if (category) query.category = category;
        if (priority) query.priority = priority;

        // Search in title and description
        if (search) {
            query.$or = [
                { title: { $regex: search, $options: 'i' } },
                { description: { $regex: search, $options: 'i' } }
            ];
        }

        // Sort options
        let sortOption = { createdAt: -1 }; // Default: newest first
        if (sort === 'oldest') sortOption = { createdAt: 1 };
        if (sort === 'priority') sortOption = { priority: -1, createdAt: -1 };
        if (sort === 'status') sortOption = { status: 1, createdAt: -1 };

        // Pagination
        const skip = (parseInt(page) - 1) * parseInt(limit);

        const complaints = await Complaint.find(query)
            .sort(sortOption)
            .skip(skip)
            .limit(parseInt(limit))
            .populate('student', 'name email studentId hostelBlock roomNumber')
            .populate('assignedTo', 'name email');

        const totalComplaints = await Complaint.countDocuments(query);

        // Get overall statistics
        const stats = {
            total: await Complaint.countDocuments(),
            pending: await Complaint.countDocuments({ status: 'pending' }),
            inProgress: await Complaint.countDocuments({ status: 'in-progress' }),
            resolved: await Complaint.countDocuments({ status: 'resolved' }),
            rejected: await Complaint.countDocuments({ status: 'rejected' }),
            byCategory: {
                maintenance: await Complaint.countDocuments({ category: 'maintenance' }),
                food: await Complaint.countDocuments({ category: 'food' }),
                cleanliness: await Complaint.countDocuments({ category: 'cleanliness' }),
                security: await Complaint.countDocuments({ category: 'security' }),
                electricity: await Complaint.countDocuments({ category: 'electricity' }),
                water: await Complaint.countDocuments({ category: 'water' }),
                internet: await Complaint.countDocuments({ category: 'internet' }),
                other: await Complaint.countDocuments({ category: 'other' })
            }
        };

        res.json({
            success: true,
            data: {
                complaints,
                stats,
                pagination: {
                    currentPage: parseInt(page),
                    totalPages: Math.ceil(totalComplaints / parseInt(limit)),
                    totalComplaints,
                    limit: parseInt(limit)
                }
            }
        });
    } catch (error) {
        console.error('Get all complaints error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch complaints'
        });
    }
});

// @route   PATCH /api/complaints/:id/status
// @desc    Update complaint status
// @access  Private (Admin, Warden)
router.patch('/:id/status', [
    authenticate,
    requireAdminOrWarden,
    body('status').isIn(['pending', 'in-progress', 'resolved', 'rejected']).withMessage('Invalid status'),
    body('adminResponse').optional().trim().isLength({ max: 1000 }).withMessage('Admin response cannot exceed 1000 characters'),
    body('priority').optional().isIn(['low', 'medium', 'high']).withMessage('Priority must be low, medium, or high')
], async (req, res) => {
    try {
        // Check validation errors
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                success: false,
                message: errors.array()[0].msg
            });
        }

        const { status, adminResponse, priority } = req.body;

        const complaint = await Complaint.findById(req.params.id);

        if (!complaint) {
            return res.status(404).json({
                success: false,
                message: 'Complaint not found'
            });
        }

        // Update fields
        const updates = {};
        if (status) updates.status = status;
        if (adminResponse) updates.adminResponse = adminResponse;
        if (priority) updates.priority = priority;

        // Add to status history if status is changing
        if (status && status !== complaint.status) {
            const historyEntry = {
                status,
                updatedAt: new Date(),
                note: adminResponse || `Status changed to ${status}`
            };

            // Avoid CastError by not setting updatedBy for the hardcoded 'admin' user
            if (req.user.userId !== 'admin') {
                historyEntry.updatedBy = req.user.userId;
            }

            complaint.statusHistory.push(historyEntry);
        }

        // Apply updates
        Object.assign(complaint, updates);
        await complaint.save();

        // Populate and return
        await complaint.populate('student', 'name email studentId hostelBlock roomNumber');

        res.json({
            success: true,
            message: 'Complaint updated successfully',
            data: { complaint }
        });
    } catch (error) {
        console.error('Update complaint error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update complaint'
        });
    }
});

// @route   PATCH /api/complaints/:id/assign
// @desc    Assign complaint to a warden
// @access  Private (Admin)
router.patch('/:id/assign', authenticate, requireAdmin, async (req, res) => {
    try {
        const { wardenId } = req.body;
        
        const complaint = await Complaint.findById(req.params.id);
        
        if (!complaint) {
            return res.status(404).json({ success: false, message: 'Complaint not found' });
        }
        
        complaint.assignedTo = wardenId;
        complaint.assignedAt = new Date();
        
        // Add history entry for assignment
        complaint.statusHistory.push({
            status: complaint.status,
            updatedAt: new Date(),
            note: 'Complaint assigned to warden'
        });
        
        await complaint.save();
        await complaint.populate('student', 'name email studentId hostelBlock roomNumber');
        await complaint.populate('assignedTo', 'name email');
        
        res.json({
            success: true,
            message: 'Complaint assigned successfully',
            data: { complaint }
        });
    } catch (error) {
        console.error('Assign complaint error:', error);
        res.status(500).json({ success: false, message: 'Failed to assign complaint' });
    }
});

// @route   GET /api/complaints/admin/stats
// @desc    Get complaint statistics for dashboard
// @access  Private (Admin)
router.get('/admin/stats', authenticate, requireAdmin, async (req, res) => {
    try {
        const stats = {
            total: await Complaint.countDocuments(),
            unassigned: await Complaint.countDocuments({ assignedTo: null }),
            pending: await Complaint.countDocuments({ status: 'pending' }),
            inProgress: await Complaint.countDocuments({ status: 'in-progress' }),
            resolved: await Complaint.countDocuments({ status: 'resolved' }),
            rejected: await Complaint.countDocuments({ status: 'rejected' }),
            byCategory: {
                maintenance: await Complaint.countDocuments({ category: 'maintenance' }),
                food: await Complaint.countDocuments({ category: 'food' }),
                cleanliness: await Complaint.countDocuments({ category: 'cleanliness' }),
                security: await Complaint.countDocuments({ category: 'security' }),
                electricity: await Complaint.countDocuments({ category: 'electricity' }),
                water: await Complaint.countDocuments({ category: 'water' }),
                internet: await Complaint.countDocuments({ category: 'internet' }),
                other: await Complaint.countDocuments({ category: 'other' })
            },
            byPriority: {
                low: await Complaint.countDocuments({ priority: 'low' }),
                medium: await Complaint.countDocuments({ priority: 'medium' }),
                high: await Complaint.countDocuments({ priority: 'high' })
            }
        };

        // Get recent complaints
        const recentComplaints = await Complaint.find()
            .sort({ createdAt: -1 })
            .limit(5)
            .populate('student', 'name email studentId');

        res.json({
            success: true,
            data: {
                stats,
                recentComplaints
            }
        });
    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch statistics'
        });
    }
});

export default router;
