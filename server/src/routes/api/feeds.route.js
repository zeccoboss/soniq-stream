const express = require("express");
const router = express.Router();
const optionalJWT = require("../../middlewares/optional-jwt.middleware");

const {
	getDiscover,
	getExplore,
	getForYou,
	getSection,
} = require("../../controllers/users/feeds.controller");

router.get("/discover", getDiscover);
router.get("/explore", getExplore);
router.get("/sections/:key", getSection);
router.get("/for-you", optionalJWT, getForYou);
// verifyJWT;

module.exports = router;
