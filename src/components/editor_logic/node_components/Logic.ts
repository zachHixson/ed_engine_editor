import Node from './Node';
import Node_Connection from './Node_Connection';
import Core from '@/core';
import { useI18nStore } from '@/stores/I18n';

const { Vec2 } = Core;
type Vec2 = Core.Vec2;

export default class Logic extends Core.Asset_Base implements Core.iEditorLogic {
    private _nextGraphId: number = 0;

    id: symbol;
    name: string;
    graphs: Graph[] = [];
    nodes: Core.iEditorNode[] = [];
    connections: Core.iNodeConnection[] = [];
    selectedGraphId: number = 0;
    selectedNodes: Core.iEditorNode[] = [];
    localVariables: Map<string, Core.iEditorVariable> = new Map();
    sortOrder: number = 0;

    constructor(){
        super();
        this.id = Symbol();
        this.name = this.id.toString();
    }

    get category_ID(){return Core.CATEGORY_ID.LOGIC}
    get nextGraphId(){return this._nextGraphId++}
    get graphNavState(): Core.NavState {
        return this.graphs.find(graph => graph.id == this.selectedGraphId)!.navState;
    }
    get defaultNavState(){return {
        offset: new Vec2(0, 0),
        zoomFac: 1,
    }}

    set graphNavState(newState: Core.NavState | Core.iNavState){
        this.graphs[this.selectedGraphId].navState.copy(newState);
    }

    toSaveData(assetIDs: Core.Cached_Generator<symbol, number>): Core.LogicSave {
        const getNumGen = ()=>{
            let next = 0;
            return ()=>next++;
        };
        const nodeIDMaps: Core.NodeIDMaps<symbol, number> = {
            assetIDs,
            nodeIDs: new Core.Cached_Generator<symbol, number>(getNumGen()),
        };
        const connectionIDs = new Core.Cached_Generator<symbol, number>(getNumGen());

        return [
            ...this.getBaseAssetData(assetIDs),
            this.selectedGraphId,
            this.graphs.map(g => g.toSaveData()),
            this.nodes.map(n => n.toSaveData(nodeIDMaps)),
            this.connections.map(c => c.toSaveData(connectionIDs, nodeIDMaps.nodeIDs)),
        ];
    }

    static fromSaveData(data: Core.LogicSave, assetIDs: Core.Cached_Generator<number, symbol>, nodeAPI: Core.iEditorAPI): Logic {
        return new Logic()._loadSaveData(data, assetIDs, nodeAPI);
    }

    private _loadSaveData(data: Core.LogicSave, assetIDs: Core.Cached_Generator<number, symbol>, nodeAPI: Core.iEditorAPI): Logic {
        const nodeMap = new Map<symbol, Core.iEditorNode>();
        const newSymbol = ()=>Symbol();
        const nodeIDMaps = {
            assetIDs,
            nodeIDs: new Core.Cached_Generator<number, symbol>(newSymbol)
        };
        const connectionIDs = new Core.Cached_Generator<number, symbol>(newSymbol);

        this.loadBaseAssetData(data, assetIDs);

        this.graphs = data[4].map(graph => {
            this._nextGraphId = Math.max(this._nextGraphId, graph[0] + 1);
            return Graph.fromSaveData(graph);
        });
        this.nodes = data[5].map(nodeData => {
            return Node.fromSaveData(nodeData, nodeIDMaps, this, nodeAPI);
        });

        this.nodes.forEach(node => {
            nodeMap.set(node.nodeId, node);
        });

        this.connections = data[6].map(connectionData => {
            return Node_Connection.fromSaveData(connectionData, connectionIDs, nodeIDMaps.nodeIDs, nodeMap);
        });

        //dispatch node event
        this.nodes.forEach(node => {
            node.logicLoaded && node.logicLoaded(this);
        });

        return this;
    }

    addGraph(){
        const id = this.nextGraphId;
        const newGraph = new Graph(id);

        this.graphs.push(newGraph);

        if (this.selectedGraphId == null){
            this.selectedGraphId = newGraph.id;
        }
    }

    deleteGraph(id: number): void {
        let idx: number = -1;

        for (let i = 0; idx < 0 && i < this.graphs.length; i++){
            if (this.graphs[i].id == id){
                idx = i;
            }
        }

        if (idx < 0){
            console.trace(`Error deleting graph. Graph ID ${id} does not exist on logic script ${this.name}`);
            return;
        }

        //delete graph and relevant nodes
        this.nodes.forEach(node => {
            if (node.graphId == id){
                this.deleteNode(node);
            }
        });

        this.graphs.splice(idx, 1);

        //add new graph if no more graphs exist
        if (this.graphs.length < 1){
            this.addGraph();
            this.selectedGraphId = this.graphs[0].id;
            return;
        }

        //select next graph in list if the deleted graph was the selected one
        if (id == this.selectedGraphId){
            const nextIdx = Math.min(this.graphs.length - 1, idx);
            this.selectedGraphId = this.graphs[nextIdx].id;
        }
    }

    addNode(templateId: string, pos: Vec2, nodeAPI: Core.iEditorAPI, nodeRef?: Core.iEditorNode): Core.iEditorNode {
        const newNode = nodeRef ?? new Node(templateId, Symbol(), pos, this, this.selectedGraphId, nodeAPI);

        this.nodes.push(newNode);

        return newNode
    }

    deleteNode(nodeRef: Core.iEditorNode): void {
        let nodeIdx: number | null = null;

        for (let i = 0; nodeIdx == null && i < this.nodes.length; i++){
            const node = this.nodes[i];

            if (node.nodeId == nodeRef.nodeId){
                nodeIdx = i;
            }
        }

        if (nodeIdx == null) return;

        this.nodes.splice(nodeIdx, 1);
    }

    addConnection(connectionObj: Core.iNodeConnection): void {
        this.connections.push(connectionObj);
    }

    removeConnection(id: symbol, connectionobj?: Core.iNodeConnection): boolean {
        for (let i = 0; i < this.connections.length; i++){
            const connection = this.connections[i];

            if (connection.id == id || (connectionobj == connection)){
                this.connections.splice(i, 1);
                return true;
            }
        }

        return false;
    }

    setLocalVariable(name: string, type: Core.Node_Enums.SOCKET_TYPE, isList: boolean): void {
        name = name.trim().toLowerCase();
        this.localVariables.set(name, {type, isList});
    }

    getLocalVariable(name: string): Core.iEditorVariable | undefined {
        name = name.trim().toLowerCase();
        return this.localVariables.get(name);
    }

    deleteLocalVariable(name: string): void {
        name = name.trim().toLowerCase();
        this.localVariables.delete(name);
    }
};

class Graph {
    id: number;
    name: string;
    navState: Core.NavState;

    constructor(id: number){
        this.id = id;
        this.name =  useI18nStore().t('logic_editor.graph_prefix') + this.id;
        this.navState =  new Core.NavState();
    }

    toSaveData(): Core.GraphSave {
        return [
            this.id,
            this.name,
            this.navState.toSaveData(),
        ];
    }

    static fromSaveData(data: Core.GraphSave): Graph {
        const newGraph = new Graph(data[0]);
        newGraph.name = data[1];
        newGraph.navState = Core.NavState.fromSaveData(data[2]);
        return newGraph;
    }
}
