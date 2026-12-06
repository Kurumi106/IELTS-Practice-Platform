const { SKILLS } = require("../config/ieltsMeta");

const getAllSkills = async () => {
    return SKILLS;
};

module.exports = {
    getAllSkills
};
