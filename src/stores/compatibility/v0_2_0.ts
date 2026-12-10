import { Updates } from "./Updates";
import { ProjectSaveOld } from "./v0_2_0/types";
import dataClassesToArrays from "./v0_2_0/dataClassesToArrays";
import updateSprites from "./v0_2_0/updateSprites";

Updates.add<ProjectSaveOld>({
    version: [0, 2, 0],
    updateCallback: data => {
        const arrayedData = dataClassesToArrays(data);
        updateSprites(arrayedData);
    }
});
