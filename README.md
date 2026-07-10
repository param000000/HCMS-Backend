# Online Hostel Complaint Management System - Backend

This is the backend repository for the Online Hostel Complaint Management System, built with Node.js, Express, and MongoDB.

## Tech Stack
- **Node.js** & **Express.js**
- **MongoDB** & **Mongoose** (for ODM)
- **JSON Web Tokens (JWT)** (for secure authentication)
- **Bcrypt.js** (for password hashing)
- **Express Validator** (for input validation)
- **CORS** (cross-origin resource sharing)

## Installation & Setup

1. Clone or download this repository.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file in the root of the backend folder:
   ```bash
   cp .env.example .env
   ```
4. Configure the environment variables in `.env` (see table below).
5. Run the application:
   ```bash
   # Development mode with Nodemon
   npm run dev

   # Production mode
   npm start
   ```

## Environment Variables

Create a `.env` file with the following variables:

| Variable | Description | Default / Example |
|----------|-------------|-------------------|
| `PORT` | Port for the backend server | `5000` |
| `MONGODB_URI` | MongoDB Connection URI | `mongodb://localhost:27017/hostel-cms` |
| `JWT_SECRET` | Secret token for signing JWT keys | `your_secret_key` |
| `ALLOWED_EMAIL_DOMAIN` | Email validation suffix domain | `@college.edu` |
| `FRONTEND_URL` | Frontend client origin URL for CORS | `http://localhost:5173` |

## API Endpoints

### Authentication (`/api/auth`)
- `POST /signup` - Register a new student/warden/admin
- `POST /login` - Login to the system
- `GET /me` - Get current authenticated user details

### Complaints (`/api/complaints`)
- `POST /` - Create a complaint (Students only)
- `GET /my-complaints` - View logged-in student's complaints
- `GET /:id` - View single complaint details
- `GET /warden/assignments` - View complaints assigned to the logged-in warden

### Administration (`/api/admin`)
- `POST /admin/wardens` - Create a warden account (Admin only)
- `GET /admin/wardens` - Get all warden list and statistics
- `PATCH /:id/assign` - Route a complaint to a specific warden
- `GET /admin/all` - Get all complaints with status and category filters
- `GET /admin/stats` - Fetch overall stats (pending, resolved, etc.)
- `PATCH /:id/status` - Update complaint status and add warden remarks
