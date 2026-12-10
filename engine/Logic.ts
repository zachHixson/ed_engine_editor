import Node, { type iEventData } from './Node';
import Engine from './Engine';
import {
    Instance_Object,
    iEngineLogic,
    iEngineOutTrigger,
    iEngineOutput,
    iEngineInTrigger,
    iEngineInput,
    iEngineVariable,
    CATEGORY_ID,
    iEventContext,
    LogicSave,
    NodeSave,
    ConnectionSave,
} from '@engine/core/core';
import { SOCKET_TYPE } from './core/nodes/Node_Enums';
import { Cached_Generator } from './core/Cached_Generator';

export default class Logic implements iEngineLogic {
    private static _curEventKey = 0;

    private _nodes: Node[] = [];
    private _localVariableDefaults: Map<string, iEngineVariable> = new Map();

    id: symbol;
    name: string;
    graphNames = new Map<number, string>();
    events = new Map<string, Node[]>();

    constructor(logicData: LogicSave, assetIDs: Cached_Generator<number, symbol>, engine: Engine){
        this.id = assetIDs.getVal(logicData[0]);
        this.name = logicData[1];

        const nodeIDMaps = {
            assetIDs,
            nodeIDs: new Cached_Generator<number, symbol>(()=>Symbol()),
        };
        const nodeMap = new Map<number, Node>();
        const graphList = logicData[4];
        const nodeDataList = logicData[5];
        const connectionDataList = logicData[6];

        //populate graph name map
        graphList.forEach(graphData => this.graphNames.set(graphData[0], graphData[1]));

        //create all nodes
        nodeDataList.forEach((nodeData: NodeSave) => {
            const newNode = new Node(nodeData, nodeIDMaps, this, engine);
            nodeMap.set(nodeData[1], newNode);
            this._nodes.push(newNode);

            if (newNode.isEvent){
                let eventArr = this.events.get(nodeData[0]);

                if (!eventArr){
                    eventArr = [];
                    this.events.set(nodeData[0], eventArr);
                }

                eventArr.push(newNode);
            }
        });

        //create and link connections
        connectionDataList.forEach((connection: ConnectionSave) => {
            const startNode = nodeMap.get(connection[4])!;
            const endNode = nodeMap.get(connection[5])!;
            const allStartSockets = new Map<string, iEngineOutTrigger | iEngineOutput>();
            const allEndSockets = new Map<string, iEngineInTrigger | iEngineInput>();
            const startSocketId = connection[2];
            const endSocketID = connection[3];

            startNode.outTriggers.forEach((oTrigger, key) => allStartSockets.set(key, oTrigger));
            startNode.outputs.forEach((output, key) => allStartSockets.set(key, output));
            endNode.inTriggers.forEach((iTrigger, key) => allEndSockets.set(key, iTrigger));
            endNode.inputs.forEach((input, key) => allEndSockets.set(key, input));

            allStartSockets.get(startSocketId)!.connection = allEndSockets.get(endSocketID)!;
            allEndSockets.get(endSocketID)!.connection = allStartSockets.get(startSocketId)!;
        });
    }

    get category_ID(){return CATEGORY_ID.LOGIC};
    get localVariableDefaults(){return this._localVariableDefaults};

    private createEventContext(instance: Instance_Object): iEventContext {
        return { eventKey: Logic._curEventKey++, instance: instance };
    }

    executeEvent(eventName: string, instance: Instance_Object, data: iEventData): void {
        const event = this.events.get(eventName);

        if (!event) return;

        event.forEach(event => {
            event.executeEvent(data, this.createEventContext(instance));
        });
    }

    dispatchOnCreate(instance: Instance_Object): void {
        for (let i = 0; i < this._nodes.length; i++){
            const curNode = this._nodes[i];
            curNode.onCreate(this.createEventContext(instance));
        }
    }

    dispatchLogicLoaded(): void {
        for (let i = 0; i < this._nodes.length; i++){
            const curNode = this._nodes[i];
            curNode.logicLoaded(this);
        }
    }

    dispatchAfterGameDataLoaded(): void {
        for (let i = 0; i < this._nodes.length; i++){
            const curNode = this._nodes[i];
            curNode.afterGameDataLoaded();
        }
    }

    setLocalVariableDefault(name: string, value: unknown, type: SOCKET_TYPE, isList: boolean): void {
        const varName = name.trim().toLowerCase();
        this._localVariableDefaults.set(varName, {value, type, isList});
    }
}
