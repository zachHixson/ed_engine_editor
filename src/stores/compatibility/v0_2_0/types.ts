export type NavSaveData = [
    x: number,
    y: number,
    zoomFactor: number
]

export type AssetSaveOld = {
    id: number;
    name: string;
    sort: number;
};

export type SpriteSaveOld = AssetSaveOld & {
    frmLst: Array<string>,
    navDat: NavSaveData,
};

export type GameObjectSaveOld = AssetSaveOld & {
	strtFrm: number,
	sprID: number | '',
	animFPS: number,
	loopAnim: 1 | 0,
	playAnim: 1 | 0,
	zDepth: number,
	isSolid: 1 | 0,
	useGrav: 1 | 0,
	tgrExit: 1 | 0,
	exitBeh: string,
	keepCamSet: 1 | 0,
	custLog: 1 | 0,
	logScrID: number | '',
	grpList: Array<string>,
};

export type vec = [x: number, y: number];

export type CameraSaveOld = {
    _size: number,
   	pos: vec,
	vel: vec,
	moveType: string,
	scrDir: string,
	scrSpeed: number,
	flwObjId: number | '',
	flwType: string,
};

export type InstanceBaseSaveOld = {
   	id: number,
	name: string,
	instType: string,
	pos: vec,
	zDepOvr: number | '',
	groups: Array<string>,
	strtFrmOvr: number | '',
	fpsOvr: number | '',
	animLoopOvr: 0 | 1 | 2,
	animPlayingOvr: 0 | 1 | 2,
};

export type InstanceSpriteSaveOld = InstanceBaseSaveOld & {
    sprID: number,
};

export type InstanceObjectSaveOld = InstanceBaseSaveOld & {
    srcObjID: number,
    zDepOvr: number | '',
    colOvr: string,
};

export type InstanceLogicSaveOld = InstanceObjectSaveOld & {
    logId: number,
};

export type InstanceExitSaveOld = InstanceBaseSaveOld & {
    detBktrk: 1 | 0,
    isEnd: 1 | 0,
    dstRmID: number | '',
    dstRmExit: number | '',
    trnsType: string,
    endDlg: string,
};

export type RoomSaveOld = AssetSaveOld & {
    camDat: CameraSaveOld,
    instList: Array<InstanceBaseSaveOld>,
    bgCol: string,
    persist: 1 | 0,
    gravOn: 1 | 0,
    gravStr: number,
    navDat: NavSaveData,
};

export type GraphSaveOld = {
    ID: number,
    name: string,
    navDat: NavSaveData,
};

export type NodeSaveOld = {
    tmplID: string,
    nodeID: number,
    graphID: number,
    pos: vec,
    inps: Array<[string, string | number]>,
    wdgDat: Record<string, unknown>,
    ext: unknown,
};

export type ConnectionSaveOld = {
	ID: number,
	graphID: number,
	sSocID: string,
	eSocID: string,
	sNodeID: number,
	eNodeID: number,
};

export type LogicSaveOld = AssetSaveOld & {
    selGraphID: number,
    graphLst: Array<GraphSaveOld>,
    nodeDatLst: Array<NodeSaveOld>,
    cncDatLst: Array<ConnectionSaveOld>,
};

export type ProjectSaveOld = {
    projectName: string,
    editor_version: string,
    selectedRoomId: number | null,
    startRoom: number | null,
    sprites: Array<SpriteSaveOld>,
    objects: Array<GameObjectSaveOld>,
    rooms: Array<RoomSaveOld>,
    logic: Array<LogicSaveOld>,
};

export type CameraSaveNew = [
    size: number,
	pos: vec,
	vel: vec,
	moveType: string,
	scrollDir: string,
	scrollSpeed: number,
	followObjId: number | '',
	followType: string,
];

const enum LoopOverride {
    NULL = 0,
    FALSE = 1,
    TRUE = 2,
};

const enum PlayingOverride {
    NULL = 0,
    FALSE = 1,
    TRUE = 2,
};

export type InstanceBaseSaveNew = [
	id: number,
	name: string,
	instType: string,
	pos: number,
	zDepthOverride: number | '',
	groups: Array<string>,
	startFrameOverride: number | '',
	fpsOverride: number | '',
	animLoopOverride: LoopOverride,
	animPlayingOverride: PlayingOverride,
];

export type InstanceSpriteSaveNew = [
    ...InstanceBaseSaveNew,
    spriteId: number | '',
];

export type InstanceObjectSaveNew = [
    ...InstanceBaseSaveNew,
    sourceObjId: number,
    zDepthOverride: number | '',
    collisionOverride: string,
];

export type InstanceLogicSaveNew = [
    ...InstanceObjectSaveNew,
    logicId: number,
];

export type InstanceExitSaveNew = [
    ...InstanceBaseSaveNew,
    detectBackTrack: 0 | 1,
    isEnd: 0 | 1,
    destRoomId: number | '',
    destRoomExit: number | '',
    transitionType: string,
    endDialog: string,
];

export type AssetSaveNew = [
    id: number,
	assetName: string,
	sortOrder: number,
];

export type SpriteSaveNew = [
    ...AssetSaveNew,
    frameList: Array<string>,
    navData: NavSaveData,
];

export type GameObjectSaveNew = [
    ...AssetSaveNew,
	startFrame: number,
	spriteId: number | '',
	animFPS: number,
	loopAnim: 1 | 0,
	playAnim: 1 | 0,
	zDepth: number,
	isSolid: 1 | 0,
	useGrav: 1 | 0,
	triggerExit: 1 | 0,
	exitBehavior: string,
	keepCamSettings: 1 | 0,
	customLogic: 1 | 0,
	logicScriptId: number | '',
	groupList: Array<string>,
];

export type RoomSaveNew = [
    ...AssetSaveNew,
    camData: CameraSaveNew,
    instanceList: Array<InstanceBaseSaveNew>,
    bgColor: string,
    persist: 1 | 0,
    useGravity: 1 | 0,
    gravityStrength: number,
    navData: NavSaveData,
];

export type GraphSaveNew = [
    id: number,
    name: string,
    navData: NavSaveData,
];

export type NodeSaveNew = [
    templateId: string,
    nodeId: number,
    graphId: number,
    pos: vec,
    inputs: Array<[inputId: string, inputData: number | string]>,
    widgetData: unknown,
    extra: unknown,
];

export type ConnectionSaveNew = [
	id: number,
	graphId: number,
	startSocketId: string,
	endSocketId: string,
	startNodeId: number,
	endNodeId: number,
];

export type LogicSaveNew = [
    ...AssetSaveNew,
    selectedGraphId: number,
    graphList: Array<GraphSaveNew>,
    nodeDataList: Array<NodeSaveNew>,
    connectionDataList: Array<ConnectionSaveNew>,
];

export type ProjectSaveNew = {
    projectName: string,
    editor_version: string,
    selectedRoomId: number | null,
    startRoom: number | null,
    sprites: SpriteSaveNew[],
    objects: GameObjectSaveNew[],
    rooms: RoomSaveNew[],
    logic: LogicSaveNew[],
}
