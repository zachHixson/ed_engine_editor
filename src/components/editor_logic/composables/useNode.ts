import { default as Node_Obj } from '../node_components/Node';
import type Logic from '../node_components/Logic';
import Node_Connection from '../node_components/Node_Connection';
import { useMainStore } from '@/stores/Main';
import { useLogicEditorStore } from '@/stores/LogicEditor';
import type { ActionData, DomRefs, LogicEditorState } from '../LogicMain.vue';
import { LOGIC_ACTION } from '../LogicMain.vue';
import Core from '@/core';
import { ActionCallbackData } from '@engine/core/interfaces';

export type ActionAddNodeProps = {actionType: LOGIC_ACTION.ADD_NODE, templateId: string, nodeRef?: Core.iEditorNode};
export type ActionDeleteNodesProps = {actionType: LOGIC_ACTION.DELETE_NODES, nodeRefList: Core.iEditorNode[], connectionRefMap?: Map<Core.iEditorLogic, Core.iNodeConnection[]>};
export type ActionMoveNodesProps = {actionType: LOGIC_ACTION.MOVE, nodeRefList: Core.iEditorNode[], velocity: Readonly<Vec2>};

const { Vec2 } = Core;
type Vec2 = Core.Vec2;

export default function useNode(
    props: { selectedAsset: Logic },
    domRefs: DomRefs,
    actionData: ActionData,
    state: LogicEditorState,
    clientToNavPos: (pos: Vec2)=>Vec2,
){
    const { nodeViewportRef } = domRefs;
    const { actionMap, revertMap, undoStore } = actionData;
    const { selectedNodes, navHotkeyTool, isDraggingNode, visibleNodes, mouseDownPos, shiftDown } = state;
    const mainStore = useMainStore();
    const logicEditorStore = useLogicEditorStore();

    const contentsBounds = [0, 0, 0, 0];

    function nodeClick({nodeObj, event}: {nodeObj: Core.iEditorNode, event: MouseEvent}): void {
        const mousePos = new Vec2(event.clientX, event.clientY);

        if (mouseDownPos.distanceTo(mousePos) < 2){
            deselectAllNodes();
            selectedNodes.value.push(nodeObj);
        }
    }

    function nodeDown(node: Core.iEditorNode): void {
        const alreadySelected = !!selectedNodes.value.find(n => n.nodeId == node.nodeId);
        const navHotkeyActive = navHotkeyTool.value != null;
        const navToolSelected = logicEditorStore.getSelectedNavTool != null;

        if (!alreadySelected) {
            if (!shiftDown.value){
                deselectAllNodes();
            }

            selectedNodes.value.push(node);
        }

        if (!(navHotkeyActive || navToolSelected)){
            isDraggingNode.value = true;
        }
    }

    function nodeMoveEnd(): void {
        const data = {actionType: LOGIC_ACTION.MOVE, nodeRefList: selectedNodes.value, velocity: new Vec2()} as Core.ActionCallbackData;
        actionMoveNodes(data, true);
        updateNodeBounds();
    }

    function getNewNodePos(variation = 50): Vec2 {
        const vpBounds = nodeViewportRef.value!.getBoundingClientRect();
        const vpUl = new Vec2(vpBounds.left, vpBounds.top);
        const vpBr = new Vec2(vpBounds.right, vpBounds.bottom);
        const midpoint = vpUl.clone().add(vpBr).divideScalar(2);
        const navPos = clientToNavPos(midpoint);
        const ul = new Vec2(-variation, -variation);
        const br = new Vec2(variation, variation);
        navPos.add(new Vec2(0, 0).randomize(ul, br));

        return navPos;
    }

    function updateNodeBounds(nodes = visibleNodes.value): void {
        if (nodes.length == 0){
            contentsBounds.forEach((_, idx) => contentsBounds[idx] = 0);
            return;
        }

        //calculate client/screen space bounds
        const firstBoundingRect = nodes[0].domRef!.getBoundingClientRect();
        const ul = new Vec2(firstBoundingRect.left, firstBoundingRect.top);
        const br = new Vec2(firstBoundingRect.right, firstBoundingRect.bottom);
        const vpBounds = nodeViewportRef.value!.getBoundingClientRect();
        const vpSize = new Vec2(vpBounds.right - vpBounds.left, vpBounds.bottom - vpBounds.top);
        const vpOrigin = new Vec2(vpBounds.left, vpBounds.top);
        const navZoom = props.selectedAsset.graphNavState.zoomFac;
        const navOrigin = props.selectedAsset.graphNavState.offset.clone().multiplyScalar(navZoom);

        for (let i = 1; i < nodes.length; i++){
            const curNodeBounds = nodes[i].domRef!.getBoundingClientRect();
            ul.x = Math.min(ul.x, curNodeBounds.left);
            ul.y = Math.min(ul.y, curNodeBounds.top);
            br.x = Math.max(br.x, curNodeBounds.right);
            br.y = Math.max(br.y, curNodeBounds.bottom);
        }

        //align "world space" origin with center of viewport
        ul.subtract(navOrigin).subtract(vpOrigin).subtract(vpSize.clone().divideScalar(2));
        br.subtract(navOrigin).subtract(vpOrigin).subtract(vpSize.clone().divideScalar(2));
        ul.divideScalar(navZoom);
        br.divideScalar(navZoom);

        //commit result
        contentsBounds[0] = ul.x;
        contentsBounds[1] = -ul.y;
        contentsBounds[2] = br.x;
        contentsBounds[3] = -br.y;
    }

    function selectAllNodes(): void {
        selectedNodes.value.splice(0);
        selectedNodes.value.push(...props.selectedAsset.nodes);
    }

    function deselectAllNodes(): void {
        selectedNodes.value.splice(0);
    }

    function deleteSelectedNodes(): void {
        const protectedNodes: Core.iEditorNode[] = [];
        const deletableNodes = selectedNodes.value.filter(node => {
            if (node.editorCanDelete) return true;

            protectedNodes.push(node);
            return false;
        });

        if (deletableNodes.length){
            const data = {actionType: LOGIC_ACTION.DELETE_NODES, nodeRefList: deletableNodes} as Core.ActionCallbackData;
            actionDeleteNodes(data, true);
            deselectAllNodes();
        }

        protectedNodes.forEach(node => node.onDeleteStopped(protectedNodes));
    }

    function copySelectedToClipboard(): void {
        const nodesToCopy = selectedNodes.value.filter(node => !node.doNotCopy);
        const getNumGen = ()=>{
            let next = 0;
            return ()=>next++;
        };
        const assetIDs = new Core.Cached_Generator<symbol, number>(getNumGen());
        const nodeIDs = new Core.Cached_Generator<symbol, number>(getNumGen());
        const connectionIDs = new Core.Cached_Generator<symbol, number>(getNumGen());

        if (nodesToCopy.length < selectedNodes.value.length){
            logicEditorStore.addError({
                errorId: Symbol(),
                logicId: selectedNodes.value[0].parentScript.id,
                nodeId: selectedNodes.value[0].nodeId,
                msgId: 'node.nodes_not_copied',
                fatal: false,
            });
        }
        if (nodesToCopy.length <= 0) return;

        const nodeMap = new Map<symbol, Core.iEditorNode>();
        const nodeIDMaps: Core.NodeIDMaps<symbol, number> = { nodeIDs, assetIDs };
        const connectionList= nodesToCopy[0].parentScript.connections;
        const nodeData: Core.NodeSave[] = [];
        const connectionData: Core.ConnectionSave[] = [];
        const boundsCenter = new Vec2(0, 0);

        //calculate node bounds
        nodesToCopy.forEach(node => {
            boundsCenter.add(node.pos);
        });

        boundsCenter.divideScalar(nodesToCopy.length);

        //add all selected nodes to map
        nodesToCopy.forEach(node => {
            const data = node.toSaveData(nodeIDMaps);
            const pos = data[3]

            pos[0] -= boundsCenter.x;
            pos[1] -= boundsCenter.y;

            nodeMap.set(node.nodeId, node);
            nodeData.push(data);
        });

        //Only copy connections where both ends are contained within selection
        connectionList.forEach(connection => {
            const isContained = nodeMap.has(connection.startNode!.nodeId) && nodeMap.has(connection.endNode!.nodeId);

            if (!isContained) return;

            connectionData.push(connection.toSaveData(connectionIDs, nodeIDs));
        });

        const numIDMap = new Map<number, symbol>();
        assetIDs.forEach((val, key) => numIDMap.set(val, key));
        const invAssetIDMap = new Core.Cached_Generator<number, symbol>(key => numIDMap.get(key)!);

        logicEditorStore.setClipboard(nodeData, connectionData, invAssetIDMap);
    }

    function actionAddNode(data: ActionCallbackData, makeCommit = true): void {
        const { templateId, nodeRef } = data as ActionAddNodeProps;
        const nodeAPI = mainStore.getNodeAPI;
        const pos = getNewNodePos();
        const newNode = props.selectedAsset.addNode(templateId, pos, nodeAPI, nodeRef);

        if (makeCommit){
            const data = {actionType: LOGIC_ACTION.ADD_NODE, templateId, nodeRef: newNode} satisfies ActionAddNodeProps;
            undoStore.commit(data);
        }

        if (!nodeRef) (newNode.onCreate as ()=>void)();
    }

    function actionPasteNodes(_:{}, makeCommit = true): void {
        const {nodeData, connectionData, assetIDs} = logicEditorStore.getClipboard;
        const posOffset = getNewNodePos();
        const nodeMap = new Map<symbol, Node_Obj>();
        const connectionList: Node_Connection[] = [];
        const nodeAPI = mainStore.getNodeAPI;
        const newSymbol = ()=>Symbol();
        const nodeIDMaps: Core.NodeIDMaps<number, symbol> = {
            assetIDs,
            nodeIDs: new Core.Cached_Generator<number, symbol>(newSymbol)
        };
        const connectionIDs = new Core.Cached_Generator<number, symbol>(newSymbol);

        if (nodeData.length <= 0) return;

        deselectAllNodes();

        nodeData.forEach(data => {
            const node = Node_Obj.fromSaveData(data, nodeIDMaps, props.selectedAsset, nodeAPI);
            node.graphId = props.selectedAsset.selectedGraphId;
            node.pos.add(posOffset);
            nodeMap.set(node.nodeId, node);
            props.selectedAsset.addNode(node.templateId, node.pos, nodeAPI, node);
            props.selectedAsset.selectedNodes.push(node);
        });

        connectionData.forEach(data => {
            const connection = Node_Connection.fromSaveData(data, connectionIDs, nodeIDMaps.nodeIDs, nodeMap);
            connection.graphId = props.selectedAsset.selectedGraphId;
            props.selectedAsset.addConnection(connection);
            connectionList.push(connection);
            connection.startNode?.onRemoveConnection(connection);
            connection.endNode?.onRemoveConnection(connection);
        });

        if (makeCommit){
            const nodeList = Array.from(nodeMap, ([_, value])=>value);
            const connectionMap = new Map().set(props.selectedAsset, connectionList);
            const data = {actionType: LOGIC_ACTION.DELETE_NODES, nodeRefList: nodeList, connectionRefMap: connectionMap} satisfies ActionDeleteNodesProps;
            undoStore.commit(data);
        }
    }

    function actionDeleteNodes(data: ActionCallbackData, makeCommit = true): void {
        const { nodeRefList } = data as ActionDeleteNodesProps;
        const connectionRefMap: Map<Core.iEditorLogic, Core.iNodeConnection[]> = new Map();

        nodeRefList.forEach(node => {
            //find and delete connections attached to the node
            const currentConnections: Core.iNodeConnection[] = [];

            node.parentScript.connections.forEach(connection => {
                const startNodeId = connection.startNode!.nodeId;
                const endNodeId = connection.endNode!.nodeId;

                if (startNodeId == node.nodeId || endNodeId == node.nodeId){
                    currentConnections.push(connection);
                }
            });

            currentConnections.forEach(connection => {
                const connectionMapGet = connectionRefMap.get(node.parentScript) ?? [];

                if (!connectionMapGet.length) connectionRefMap.set(node.parentScript, connectionMapGet);
                connectionMapGet.push(connection);
                node.parentScript.removeConnection(connection.id);
                connection.startNode?.onRemoveConnection(connection);
                connection.endNode?.onRemoveConnection(connection);
            });

            //delete node
            node.onBeforeDelete();
            node.parentScript.deleteNode(node);
        });

        if (makeCommit){
            const data = {actionType: LOGIC_ACTION.DELETE_NODES, nodeRefList: [...nodeRefList], connectionRefMap} satisfies ActionDeleteNodesProps;
            undoStore.commit(data);
        }
    }

    function actionMoveNodes(data: ActionCallbackData, makeCommit = true): void {
        const { nodeRefList, velocity } = data as ActionMoveNodesProps;
        if (makeCommit){
            const startVec = undoStore.cache.get('move_start') as Core.Vec2;

            if (startVec){
                const totalVel = nodeRefList[0].pos.clone().subtract(startVec);
                const data = {actionType: LOGIC_ACTION.MOVE, nodeRefList: [...nodeRefList], velocity: totalVel};

                undoStore.commit(data);
                undoStore.cache.delete('move_start');
            }

            return;
        }

        for (let i = 0; i < nodeRefList.length; i++){
            const curNode = nodeRefList[i];
            const newPos = curNode.pos.clone().add(velocity);

            curNode.setPos(newPos);
        }

        if (!undoStore.cache.get('move_start')){
            undoStore.cache.set('move_start', nodeRefList[0].pos.clone());
        }
    }

    function revertAddNode(data: ActionCallbackData): void {
        const { nodeRef } = data as ActionAddNodeProps;
        nodeRef!.onBeforeDelete();
        props.selectedAsset.deleteNode(nodeRef!);
    }

    function revertDeleteNodes(data: ActionCallbackData): void {
        const { nodeRefList, connectionRefMap } = data as ActionDeleteNodesProps;
        const nodeAPI = mainStore.getNodeAPI;

        nodeRefList.forEach(node => {
            node.parentScript.addNode(node.templateId, new Vec2(), nodeAPI, node);
        });

        connectionRefMap!.forEach((connectionList, parentScript) => {
            connectionList.forEach(connection => {
                parentScript.addConnection(connection);
                connection.startNode?.onNewConnection(connection);
                connection.endNode?.onNewConnection(connection);
            });
        });
    }

    function revertMoveNodes(data: ActionCallbackData): void {
        const { nodeRefList, velocity } = data as ActionMoveNodesProps;
        for (let i = 0; i < nodeRefList.length; i++){
            const curNode = nodeRefList[i];
            const newPos = curNode.pos.clone().subtract(velocity);

            curNode.setPos(newPos);
        }
    }

    actionMap.set(LOGIC_ACTION.ADD_NODE, actionAddNode);
    actionMap.set(LOGIC_ACTION.PASTE, revertDeleteNodes);
    actionMap.set(LOGIC_ACTION.DELETE_NODES, actionDeleteNodes);
    actionMap.set(LOGIC_ACTION.MOVE, actionMoveNodes);
    revertMap.set(LOGIC_ACTION.ADD_NODE, revertAddNode);
    revertMap.set(LOGIC_ACTION.PASTE, actionDeleteNodes);
    revertMap.set(LOGIC_ACTION.DELETE_NODES, revertDeleteNodes);
    revertMap.set(LOGIC_ACTION.MOVE, revertMoveNodes);

    return {
        nodeClick,
        nodeDown,
        nodeMoveEnd,
        contentsBounds,
        updateNodeBounds,
        selectAllNodes,
        deselectAllNodes,
        deleteSelectedNodes,
        copySelectedToClipboard,
        addNode: actionAddNode,
        pasteNodes: actionPasteNodes,
        deleteNodes: actionDeleteNodes,
        moveNodes: actionMoveNodes,
    };
}
