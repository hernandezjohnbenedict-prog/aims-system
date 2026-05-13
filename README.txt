AIMS MongoDB Atlas Version - Admin/User Access

HOW TO RUN
1. Open this folder in VS Code.
2. Create a .env file or edit the existing .env.example.
3. Add your MongoDB Atlas connection string:

MONGO_URI=your_mongodb_connection_string
DB_NAME=AIMS
PORT=5000

4. Run:
npm install
npm start

5. Open:
http://localhost:5000

DEFAULT ADMIN LOGIN
Email: admin@aims.com
Password: admin123

ROLE ACCESS
Admin:
- Manage users
- Manage departments
- Add/delete assets
- Approve/create issuance records
- Add returns
- Add maintenance
- View reports
- View audit trail

User:
- Register account
- Login
- View dashboard
- View/search assets
- Request asset issuance
- Submit asset return
- View only their own requests and returns

IMPORTANT
After testing, change the default admin password and your MongoDB database password.


Update added:
- Admin and User can open My Profile to change their name, department, and password.
- Changing password requires the current password and matching confirm password.
