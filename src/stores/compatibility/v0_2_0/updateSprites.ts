import { ProjectSaveNew } from "./types";
import Core from '@/core';

function decompressFrame(frame: string[]): ImageData {
    const PIXEL_COUNT = 256;
    const XPRNT = {r: 0, g: 0, b: 0, a: 0};
    const data = new Uint8ClampedArray(PIXEL_COUNT * 4);
    let dataIdx = 0;

    // Each element in the array represents either a hex value (RGB), an empty space (xprnt), or a number representing how many times to duplicate the previous hex value
    for (let i = 0; i < frame.length; i++) {
        const val = frame[i];
        const range = parseInt(val);
        const isVal = val.length == 6 || val.length == 0;

        if (isVal) {
            //is hex value or xprnt
            const {r, g, b, a} = val.length > 0 ? Core.Draw.hexToRGBA(val) : XPRNT;
            data.set([r, g, b, a], dataIdx);
            dataIdx += 4;
        }
        else {
            //is marker value
            const prevColor = [
                data[dataIdx - 4],
                data[dataIdx - 3],
                data[dataIdx - 2],
                data[dataIdx - 1],
            ];

            for (let j = 0; j < range; j++) {
                data.set(prevColor, dataIdx);
                dataIdx += 4;
            }
        }
    }

    return new ImageData(data, 16, 16);
}

export default function updateSprites(data: ProjectSaveNew): ProjectSaveNew {
    const spriteData = data.sprites;

    for (let i = 0; i < spriteData.length; i++) {
        const frames = spriteData[i][3];
        const imgDataFrames = new Array<ImageData>(frames.length);

        for (let j = 0; j < frames.length; j++) {
            const frame = frames[j].split(',');
            imgDataFrames[j] = decompressFrame(frame);
        }

        spriteData[i][3] = Core.Sprite.compressFrames(imgDataFrames);
    }

    return data;
}
