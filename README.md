# TenantOS – Multi-Tenant SaaS Application

**A multi-tenant SaaS application with JWT authentication and organization-scoped administration**

## Overview

TenantOS is a multi-tenant Software-as-a-Service application. The current implementation includes an Express/MongoDB API, organization registration, JWT authentication, `admin`/`member` authorization, and organization-scoped administration.

The dashboard still contains sample metrics and member rows; billing, invitations, analytics, platform-wide administration, and production deployment are not implemented.

## Key Features

- **Multi-Tenant Architecture** – Supports multiple organizations within a single application.
- **Tenant Isolation** – Ensures organizations can access only their authorized data.
- **Authentication & Authorization** – Secure JWT-based authentication.
- **Profile Settings** – Authenticated users can update their display name.
- **Role-Based Access Control (RBAC)** – Permission management based on user roles.
- **Organization Management** – Create, manage, and administer organizations.
- **User Management** – Manage users and assign roles within organizations.
- **RESTful APIs** – Structured backend APIs for frontend integration.
- **Database Security** – MongoDB data management with tenant-aware access controls.
- **Dashboard UI** – Organization-themed interface; dashboard metrics and sample users are placeholders.

## Technology Stack

### Frontend

- React.js
- JavaScript
- HTML5
- CSS3
- Vite

### Backend

- Node.js
- Express.js
- REST API
- JWT Authentication

### Database

- MongoDB
- Mongoose ODM

### Development Tools

- Git & GitHub
- Visual Studio Code
- Postman
- Docker

## System Architecture

```text
                    TenantOS Platform
                           |
             +-------------+-------------+
             |                           |
       Frontend Layer              Backend Layer
          React.js                 Node.js / Express
             |                           |
             |                    Authentication
             |                    Authorization
             |                    Tenant Management
             |                    User Management
             |                           |
             +-------------+-------------+
                           |
                    Database Layer
                        MongoDB
                           |
                 +---------+---------+
                 |         |         |
              Tenant 1  Tenant 2  Tenant 3
                 |         |         |
              Users     Users     Users
              Data      Data      Data
```

## Project Structure

```text
TenantOS/
├── Backend/
│   ├── .env.example
│   ├── package.json
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   └── routes/
│   └── test/
├── client/
│   ├── .env.example
│   ├── public/
│   └── src/
│       ├── assets/
│       └── pages/
├── docs/
│   └── member-4/
└── README.md
```

## Installation and Setup

1. Install Node.js 20+ and start MongoDB (local or Atlas).
2. In `Backend`, run `npm ci`, copy `.env.example` to `.env`, configure `MONGODB_URI` and a private `JWT_SECRET`, then run `npm run dev`.
3. In `client`, run `npm ci` and `npm run dev`. The default API URL is `http://localhost:5000/api`.
4. See [Backend/README.md](Backend/README.md) for environment variables and API details, and [client/README.md](client/README.md) for frontend setup.

The backend integration tests use a local MongoDB test database; see [Backend/README.md](Backend/README.md) for test setup.

## Security

Implemented controls include:
- JWT-based authentication.
- Role-based authorization.
- Tenant-aware database queries.
- Organization IDs on user records, used to scope organization reads and writes.
- Secure password hashing.
- Environment-based configuration.
- Cross-tenant access prevention.
- Protected API endpoints.
## Project Goals
1. Build a scalable multi-tenant SaaS architecture.
2. Implement secure tenant-level data isolation.
3. Develop centralized authentication and authorization.
4. Provide organization-level user and role management.
5. Design maintainable and modular backend services.
6. Establish a foundation for enterprise SaaS applications.
## Future Enhancements
- Subscription and billing management.
- Advanced analytics and reporting.
- Audit logs and activity monitoring.
- Organization-specific customization.
- Cloud deployment and auto-scaling.
- Microservices-based architecture.
- Advanced monitoring and observability.
## Contributors
Developed as a collaborative software engineering project.
Team Member	Responsibility
Member 1	Frontend Development
Member 2	Backend Development
Member 3	Database & Multi-Tenancy
Member 4	Integration & Testing

Member 4 authentication, API testing, and review materials are documented in [docs/member-4/README.md](docs/member-4/README.md).


License
This project is developed for educational and engineering purposes.
