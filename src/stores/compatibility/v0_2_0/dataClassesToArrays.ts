import type {
    ProjectSaveOld,
    ProjectSaveNew,
    AssetSaveOld,
    AssetSaveNew,
    SpriteSaveOld,
    SpriteSaveNew,
    GameObjectSaveOld,
    GameObjectSaveNew,
    RoomSaveOld,
    RoomSaveNew,
    CameraSaveOld,
    CameraSaveNew,
    InstanceBaseSaveOld,
    InstanceBaseSaveNew,
    InstanceSpriteSaveOld,
    InstanceSpriteSaveNew,
    InstanceObjectSaveOld,
    InstanceObjectSaveNew,
    InstanceLogicSaveOld,
    InstanceLogicSaveNew,
    InstanceExitSaveOld,
    InstanceExitSaveNew,
    GraphSaveOld,
    GraphSaveNew,
    ConnectionSaveOld,
    ConnectionSaveNew,
    NodeSaveOld,
    NodeSaveNew,
    LogicSaveOld,
    LogicSaveNew,
} from './types';
import { INSTANCE_TYPE } from "@engine/core/core";
import { vec2ToU32 } from "@engine/core/Util";

function getBaseAssetData(data: AssetSaveOld): AssetSaveNew {
    return [data.id, data.name, data.sort];
}

function spriteToArray(data: SpriteSaveOld): SpriteSaveNew {
    return [
        ...getBaseAssetData(data),
        data.frmLst,
        data.navDat,
    ];
}

function objectToArray(data: GameObjectSaveOld): GameObjectSaveNew {
    return [
        ...getBaseAssetData(data),
        data.strtFrm,
        data.sprID,
        data.animFPS,
        data.loopAnim,
        data.playAnim,
        data.zDepth,
        data.isSolid,
        data.useGrav,
        data.tgrExit,
        data.exitBeh,
        data.keepCamSet,
        data.custLog,
        data.logScrID,
        data.grpList,
    ];
}

function cameraToArray(data: CameraSaveOld): CameraSaveNew {
    return [
        data._size,
        data.pos,
        data.vel,
        data.moveType,
        data.scrDir,
        data.scrSpeed,
        data.flwObjId,
        data.flwType,
    ];
}

function instBaseToArray(data: InstanceBaseSaveOld): InstanceBaseSaveNew {
    const pos = {x: data.pos[0], y: data.pos[1]};
    return [
        data.id,
        data.name,
        data.instType,
        vec2ToU32(pos),
        data.zDepOvr,
        data.groups,
        data.strtFrmOvr,
        data.fpsOvr,
        data.animLoopOvr,
        data.animPlayingOvr,
    ];
}

function instSpriteToArray(data: InstanceSpriteSaveOld): InstanceSpriteSaveNew {
    return [
        ...instBaseToArray(data),
        data.sprID,
    ];
}

function instObjectToArray(data: InstanceObjectSaveOld): InstanceObjectSaveNew {
    return [
        ...instBaseToArray(data),
        data.srcObjID,
        data.zDepOvr,
        data.colOvr,
    ];
}

function instLogicToArray(data: InstanceLogicSaveOld): InstanceLogicSaveNew {
    return [
        ...instObjectToArray(data),
        data.logId
    ];
}

function instExitToArray(data: InstanceExitSaveOld): InstanceExitSaveNew {
    return [
        ...instBaseToArray(data),
        data.detBktrk,
        data.isEnd,
        data.dstRmID,
        data.dstRmExit,
        data.trnsType,
        data.endDlg,
    ];
}

function instanceToArray(data: InstanceBaseSaveOld): InstanceBaseSaveNew {
    const instType = data.instType;
    const d = data as unknown;

    switch(instType) {
        case INSTANCE_TYPE.SPRITE:
            return instSpriteToArray(d as InstanceSpriteSaveOld) as unknown as InstanceBaseSaveNew;
        case INSTANCE_TYPE.OBJECT:
            return instObjectToArray(d as InstanceObjectSaveOld) as unknown as InstanceBaseSaveNew;
        case INSTANCE_TYPE.LOGIC:
            return instLogicToArray(d as InstanceLogicSaveOld) as unknown as InstanceBaseSaveNew;
        case INSTANCE_TYPE.EXIT:
            return instExitToArray(d as InstanceExitSaveOld) as unknown as InstanceBaseSaveNew;
    }

    throw new Error("Could not update data of unknown instance type");
}

function roomToArray(data: RoomSaveOld): RoomSaveNew {
    return [
        ...getBaseAssetData(data),
        cameraToArray(data.camDat),
        data.instList.map(i => instanceToArray(i)),
        data.bgCol,
        data.persist,
        data.gravOn,
        data.gravStr,
        data.navDat,
    ];
}

function graphToArray(data: GraphSaveOld): GraphSaveNew {
    return [
        data.ID,
        data.name,
        data.navDat,
    ];
}

function nodeToArray(data: NodeSaveOld): NodeSaveNew {
    return [
        data.tmplID,
        data.nodeID,
        data.graphID,
        data.pos,
        data.inps,
        data.wdgDat,
        data.ext,
    ];
}

function connectionToArray(data: ConnectionSaveOld): ConnectionSaveNew {
    return [
        data.ID,
        data.graphID,
        data.sSocID,
        data.eSocID,
        data.sNodeID,
        data.eNodeID,
    ];
}

function logicToArray(data: LogicSaveOld): LogicSaveNew {
    return [
        ...getBaseAssetData(data),
        data.selGraphID,
        data.graphLst.map(i => graphToArray(i)),
        data.nodeDatLst.map(i => nodeToArray(i)),
        data.cncDatLst.map(i => connectionToArray(i)),
    ];
}

export default function dataClassesToArrays(data: ProjectSaveOld): ProjectSaveNew {
    const fixedData = data as unknown as ProjectSaveNew;
    fixedData.sprites = data.sprites.map(i => spriteToArray(i));
    fixedData.objects = data.objects.map(i => objectToArray(i));
    fixedData.rooms = data.rooms.map(i => roomToArray(i));
    fixedData.logic = data.logic.map(i => logicToArray(i));
    return fixedData;
}
