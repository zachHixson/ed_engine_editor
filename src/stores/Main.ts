import { defineStore } from 'pinia';
import {version as EDITOR_VERSION} from '@/../package.json';
import Node_API from '@/components/editor_logic/Node_API';
import { updateProject } from './compatibility/Compatibility'
import { useGameDataStore } from './GameData';
import { useAssetBrowserStore } from './AssetBrowser';
import { useI18nStore } from './I18n';
import Core from '@/core';

export const enum EDITOR_ID {
    ROOM = 1,
    ART,
    OBJECT,
    LOGIC,
};

export enum PLAY_STATE {
    PLAYING,
    DEBUGGING,
    NOT_PLAYING,
};

interface iState {
    projectName: string,
    inputActive: boolean,
    playState: PLAY_STATE,
    nodeAPI: Node_API,
    selectedEditor: EDITOR_ID,
}

export const useMainStore = defineStore('main', {
    state: (): iState => ({
        projectName: useI18nStore().t('editor_main.default_name'),
        inputActive: false,
        playState: PLAY_STATE.NOT_PLAYING,
        nodeAPI: new Node_API(),
        selectedEditor: EDITOR_ID.ROOM,
    }),

    getters: {
        getProjectName: (state): string => state.projectName,
        getSaveData: (state) => (): string => {
            const assetIDs = new Core.Cached_Generator<symbol, number>((()=>{
                let next = 0;
                return ()=>next++;
            })());
            const assetBrowserStore = useAssetBrowserStore();
            const gameDataStore = useGameDataStore();
            const selectedRoomID = assetBrowserStore.selectedRoom?.id;
            const startRoom = gameDataStore.getStartRoom;
            const saveObj = {
                projectName: state.projectName,
                editor_version: EDITOR_VERSION,
                selectedRoomId: selectedRoomID ? assetIDs.getVal(selectedRoomID) : null,
                startRoom: startRoom ? assetIDs.getVal(gameDataStore.getStartRoom) : null,
                sprites: gameDataStore.getSpriteSaveData(assetIDs),
                objects: gameDataStore.getObjectSaveData(assetIDs),
                rooms: gameDataStore.getRoomSaveData(assetIDs),
                logic: gameDataStore.getLogicSaveData(assetIDs),
            } satisfies Core.tSerializedGameData;

            return JSON.stringify(saveObj);
        },
        getSelectedEditor: (state): EDITOR_ID => state.selectedEditor,
        getInputActive: (state): boolean => state.inputActive,
        getPlayState: (state): PLAY_STATE => state.playState,
        getNodeAPI: (state): Node_API => state.nodeAPI as Node_API,
    },

    actions: {
        setProjectName(newName: string) {
            this.projectName = newName;
        },
        newProject(){
            const assetBrowserStore = useAssetBrowserStore();
            const gameDataStore = useGameDataStore();
            const { t } = useI18nStore();

            this.projectName = t('editor_main.default_name');
            gameDataStore.setSpriteList([]);
            gameDataStore.setObjectList([]);
            gameDataStore.setRoomList([]);
            gameDataStore.setLogicList([]);
            gameDataStore.addAsset(Core.CATEGORY_ID.ROOM);
            assetBrowserStore.deselectAllAssets();
            assetBrowserStore.selectRoom(gameDataStore.getAllRooms[0]);
        },
        loadSaveData(projString: string){
            const assetBrowserStore = useAssetBrowserStore();
            const gameDataStore = useGameDataStore();
            const assetIDs = new Core.Cached_Generator<number, symbol>(()=>Symbol());
            let loadObj: Core.tSerializedGameData;

            try {
                loadObj = JSON.parse(projString);
            }
            catch (e) {
                throw new Error('Error parsing JSON data');
            }

            updateProject(loadObj);

            this.projectName = loadObj.projectName;
            gameDataStore.loadSaveData(loadObj, assetIDs, this.nodeAPI as Node_API);

            if (loadObj.selectedRoomId != null){
                const selectedRoomID = assetIDs.getVal(loadObj.selectedRoomId);
                const room = gameDataStore.getAllRooms.find(r => r.id == selectedRoomID);
                assetBrowserStore.selectRoom(room!)
            }

            this.nodeAPI.forEachNode(node => node.afterGameDataLoaded && node.afterGameDataLoaded());
        },
        setSelectedEditor(newEditor: EDITOR_ID){ this.selectedEditor = newEditor },
        setInputActive(newState: boolean){
            this.inputActive = newState;
        },
        setPlayState(newState: PLAY_STATE): void {
            this.playState = newState;
        }
    },
})
