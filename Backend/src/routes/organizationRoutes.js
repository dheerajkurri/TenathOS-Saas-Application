import { Router } from "express";
import {
  createMember,
  getOrganization,
  listMembers,
  updateOrganization,
} from "../controllers/organizationController.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeOrganization, authorizeRoles } from "../middleware/authorize.js";

const router = Router();

router.use(authenticate);
router.use("/:organizationId", authorizeOrganization());

router.get("/:organizationId", getOrganization);
router.patch("/:organizationId", authorizeRoles("admin"), updateOrganization);
router.get("/:organizationId/members", authorizeRoles("admin"), listMembers);
router.post("/:organizationId/members", authorizeRoles("admin"), createMember);

export default router;
