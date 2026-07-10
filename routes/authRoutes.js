import express from 'express';
import jwt from 'jsonwebtoken';
import { body, validationResult } from 'express-validator';
import User from '../models/User.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = express.Router();

// Validation middleware for email domain
const validateEmailDomain = (email) => {
    const allowedDomain = process.env.ALLOWED_EMAIL_DOMAIN || '@college.edu';
    return email.endsWith(allowedDomain);
};

// Generate JWT token
const generateToken = (userId, role = 'student') => {
    return jwt.sign({ userId, role }, process.env.JWT_SECRET, {
        expiresIn: '7d' // Token expires in 7 days
    });
};

// @route   POST /api/auth/signup
// @desc    Register a new user
// @access  Public
router.post('/signup', [
    body('name').trim().isLength({ min: 2 }).withMessage('Name must be at least 2 characters long'),
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long'),
    body('role').equals('student').withMessage('Only students can register through signup')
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

        const { name, email, password, role, studentId, hostelBlock, roomNumber } = req.body;

        // Validate email domain
        if (!validateEmailDomain(email)) {
            const allowedDomain = process.env.ALLOWED_EMAIL_DOMAIN || '@college.edu';
            return res.status(400).json({
                success: false,
                message: `Email must be from the college domain (${allowedDomain})`
            });
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: 'Email already registered'
            });
        }

        // Create user
        const userData = { name, email, password, role };

        // Add student-specific fields if role is student
        if (role === 'student') {
            if (studentId) userData.studentId = studentId;
            if (hostelBlock) userData.hostelBlock = hostelBlock;
            if (roomNumber) userData.roomNumber = roomNumber;
        }

        const user = await User.create(userData);

        // Generate token
        const token = generateToken(user._id, user.role);

        res.status(201).json({
            success: true,
            message: 'User registered successfully',
            data: {
                token,
                user: {
                    id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    studentId: user.studentId,
                    hostelBlock: user.hostelBlock,
                    roomNumber: user.roomNumber
                }
            }
        });
    } catch (error) {
        console.error('Signup error:', error);
        res.status(500).json({
            success: false,
            message: 'Registration failed. Please try again.'
        });
    }
});

// @route   POST /api/auth/login
// @desc    Login user
// @access  Public
router.post('/login', [
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('password').notEmpty().withMessage('Password is required'),
    body('role').isIn(['student', 'admin', 'warden']).withMessage('Role must be either student, admin, or warden')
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

        const { email, password, role } = req.body;

        // --- ADMIN LOGIN LOGIC ---
        if (role === 'admin') {
            const adminEmail = process.env.ADMIN_EMAIL;
            const adminPassword = process.env.ADMIN_PASSWORD;

            if (email === adminEmail && password === adminPassword) {
                const token = generateToken('admin', 'admin');
                
                return res.json({
                    success: true,
                    message: 'Admin login successful',
                    data: {
                        token,
                        user: {
                            id: 'admin',
                            name: 'System Admin',
                            email,
                            role: 'admin'
                        }
                    }
                });
            } else {
                return res.status(401).json({
                    success: false,
                    message: 'Invalid email or password'
                });
            }
        }
        // --- STUDENT LOGIN LOGIC ---

        // Find user and include password field
        const user = await User.findOne({ email }).select('+password');

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        // Check if role matches
        if (user.role !== role) {
            return res.status(401).json({
                success: false,
                message: `Invalid credentials for ${role} login`
            });
        }

        // Verify password
        const isPasswordValid = await user.comparePassword(password);

        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        // Generate token
        const token = generateToken(user._id, user.role);

        res.json({
            success: true,
            message: 'Login successful',
            data: {
                token,
                user: {
                    id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    studentId: user.studentId,
                    hostelBlock: user.hostelBlock,
                    roomNumber: user.roomNumber
                }
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            success: false,
            message: 'Login failed. Please try again.'
        });
    }
});

// @route   GET /api/auth/me
// @desc    Get current user profile
// @access  Private
router.get('/me', authenticate, async (req, res) => {
    try {
        const user = await User.findById(req.user.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        res.json({
            success: true,
            data: {
                user: {
                    id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    studentId: user.studentId,
                    hostelBlock: user.hostelBlock,
                    roomNumber: user.roomNumber,
                    createdAt: user.createdAt
                }
            }
        });
    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch profile'
        });
    }
});

export default router;
