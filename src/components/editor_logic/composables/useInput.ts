import { ref, reactive, onMounted, onBeforeUnmount } from 'vue';
import { NAV_TOOL_TYPE } from '@/components/common/NavControlPanel.vue';
import { useLogicEditorStore } from "@/stores/LogicEditor";
import { DomRefs, ActionData, LogicEditorState, LogicMainEventBus, LOGIC_ACTION } from '../LogicMain.vue';
import type { iHoverSocket, IOSocket } from '../node_components/Socket.vue';
import Core from '@/core';
import type { ActionMakeConnectionProps, ActionRemoveConnectionProps } from './useConnection';
import type { ActionMoveNodesProps } from './useNode';
import type Logic from '@/components/editor_logic/node_components/Logic';

const { Vec2 } = Core;
type Vec2 = Core.Vec2;

type ConnectionMap = Map<string, Core.iNodeConnection>;
type NodeConnectionMap = Map<symbol, ConnectionMap>;

export default function useInput(
    props: { selectedAsset: Logic },
    domRefs: DomRefs,
    actionData: ActionData,
    state: LogicEditorState,
    deselectAllNodes: ()=>void,
    clientToNavPos: (pos: Vec2)=>Vec2,
    makeConnection: (props: ActionMakeConnectionProps, commit?: boolean)=>void,
    removeConnection: (props: ActionRemoveConnectionProps, commit?: boolean)=>void,
    moveNodes: (props: ActionMoveNodesProps, commit?: boolean)=>void,
){
    const { nodeViewportRef } = domRefs;
    const { hotkeyMap } = actionData;
    const { isDraggingNode, draggingConnection, inputActive, selectedNodes, visibleNodes, mouseDownPos, shiftDown } = state;

    const logicEditorStore = useLogicEditorStore();

    const selectionBoxRef = ref<HTMLDivElement>();

    const lastMouseDragPos = new Vec2();
    const selectionBox = reactive({
        active: false,
        origin: new Vec2(),
        dim: new Vec2(),
    });
    const currentSocketOver = ref<iHoverSocket | null>(null);
    const navControlPanelScroll = (event: WheelEvent)=>LogicMainEventBus.onMouseWheel.emit(event);
    const contextMenuPosition = ref<Vec2 | null>(null);

    onMounted(()=>{
        window.addEventListener('keydown', keyDown);
        window.addEventListener('keyup', keyUp);
        window.addEventListener('mouseup', mouseUp);
        nodeViewportRef.value!.addEventListener('click', mouseClick);
        nodeViewportRef.value!.addEventListener('mousedown', mouseDown);
        nodeViewportRef.value!.addEventListener('mousemove', mouseMove);
        nodeViewportRef.value!.addEventListener('mouseenter', mouseEnter);
        nodeViewportRef.value!.addEventListener('mouseleave', mouseLeave);
        nodeViewportRef.value!.addEventListener('wheel', navControlPanelScroll);
        nodeViewportRef.value!.addEventListener('contextmenu', contextMenu);
    });

    onBeforeUnmount(()=>{
        window.removeEventListener('keydown', keyDown);
        window.removeEventListener('keyup', keyUp as EventListener);
        window.removeEventListener('mouseup', mouseUp);
        nodeViewportRef.value!.removeEventListener('click', mouseClick);
        nodeViewportRef.value!.removeEventListener('mousedown', mouseDown);
        nodeViewportRef.value!.removeEventListener('mousemove', mouseMove);
        nodeViewportRef.value!.removeEventListener('mouseenter', mouseEnter);
        nodeViewportRef.value!.removeEventListener('mouseleave', mouseLeave);
        nodeViewportRef.value!.removeEventListener('wheel', navControlPanelScroll);
        nodeViewportRef.value!.removeEventListener('contextmenu', contextMenu);
    });

    function mouseClick(event: MouseEvent): void {
        const mouseUpPos = new Vec2(event.clientX, event.clientY);

        if (mouseUpPos.equalTo(mouseDownPos)){
            logicEditorStore.selectNavTool(null);
        }

        if (
            event.target == event.currentTarget &&
            !shiftDown.value &&
            mouseUpPos.distanceTo(mouseDownPos) < 5
        ){
            deselectAllNodes();
        }
    }

    function keyDown(event: KeyboardEvent): void {
        hotkeyMap.keyDown(event);
        if (event.key == 'Shift') shiftDown.value = true;
    }

    function keyUp(event: KeyboardEvent): void {
        hotkeyMap.keyUp(event);
        if (event.key == 'Shift') shiftDown.value = false;
    }

    function mouseDown(event: MouseEvent): void {
        mouseDownPos.x = event.clientX;
        mouseDownPos.y = event.clientY;
        lastMouseDragPos.copy(mouseDownPos);
        LogicMainEventBus.onMouseDown.emit(event);

        //position selection box
        if (event.button == 0 && event.target == event.currentTarget && logicEditorStore.getSelectedNavTool == null){
            const vpBounds = nodeViewportRef.value!.getBoundingClientRect();
            const vpOrigin = new Vec2(vpBounds.left, vpBounds.top);
            const startPos = new Vec2(event.clientX, event.clientY).subtract(vpOrigin);

            selectionBox.active = true;
            selectionBox.origin.copy(startPos);
            selectionBox.dim.zero();
        }
    }

    function mouseUp(event: MouseEvent): void {
        isDraggingNode.value = false;
        LogicMainEventBus.onMouseUp.emit(event);
        selectionBox.active = false;
        selectNodesInBox();

        if (draggingConnection.value){
            const socketOver = currentSocketOver.value;
            const socketData = socketOver?.socketData as (IOSocket | undefined);
            const connectionObj = draggingConnection.value!;
            const startType = !!connectionObj.startSocketEl ? connectionObj.type : socketData?.type;
            const endType = !!connectionObj.startSocketEl ? socketData?.type : connectionObj.type;
            const isTrigger = startType == endType && startType == null;
            const typeMatch = isTrigger || Core.canConvertSocket(startType!, endType!);
            const directionMatch = !!connectionObj.startSocketEl == !!socketOver?.isInput;

            draggingConnection.value = null;

            if (
                socketOver &&
                typeMatch &&
                directionMatch &&
                connectionObj.canConnect &&
                socketOver.canConnect &&
                !socketData?.disabled
            ){
                const leftNode = ((socketOver.isInput) ? socketOver.node : connectionObj.endNode) as Core.iEditorNode;
                const rightNode = (!(socketOver.isInput) ? socketOver.node : connectionObj.startNode) as Core.iEditorNode;

                if (!checkLoop(leftNode, rightNode)){
                    const data = {actionType: LOGIC_ACTION.CONNECT, connectionObj, socketOver} as ActionMakeConnectionProps;
                    actionData.undoStore.startRecording();
                    makeConnection(data);
                    return;
                }
            }

            const data = {actionType: LOGIC_ACTION.DISCONNECT, connectionObj} as ActionRemoveConnectionProps;
            actionData.undoStore.startRecording();
            removeConnection(data);
        }
    }

    function mouseEnter(): void {
        if (!inputActive.value){
            hotkeyMap.mouseEnter();
        }
        LogicMainEventBus.onMouseEnter.emit();
    }

    function mouseLeave(event: MouseEvent): void {
        hotkeyMap.mouseLeave();
        LogicMainEventBus.onMouseLeave.emit(event);
    }

    function mouseMove(event: MouseEvent): void {
        const vpBounds = nodeViewportRef.value!.getBoundingClientRect();
        const vpOrigin = new Vec2(vpBounds.left, vpBounds.top);
        const newOrigin = new Vec2(event.clientX, event.clientY).subtract(vpOrigin);
        const selectionBoxDim = new Vec2(event.clientX, event.clientY).subtract(mouseDownPos);

        LogicMainEventBus.onMouseMove.emit(event);
        selectionBox.dim.copy(selectionBoxDim);

        //if rectangle dimensions are negative, set origin to mouse position
        if (selectionBoxDim.x < 0){
            selectionBox.origin.x = newOrigin.x;
            selectionBox.dim.x = Math.abs(selectionBox.dim.x);
        }

        if (selectionBoxDim.y < 0){
            selectionBox.origin.y = newOrigin.y;
            selectionBox.dim.y = Math.abs(selectionBox.dim.y);
        }

        //calculate node velocity and move nodes if applicable
        if (isDraggingNode.value){
            const startPos = clientToNavPos(lastMouseDragPos);
            const mousePos = new Vec2(event.clientX, event.clientY);
            const mouseNavPos = clientToNavPos(mousePos);
            const velocity = mouseNavPos.subtract(startPos);
            const data = {actionType: LOGIC_ACTION.MOVE, nodeRefList: selectedNodes.value, velocity} as ActionMoveNodesProps;

            moveNodes(data, false);
            lastMouseDragPos.copy(mousePos);
        }
    }

    function contextMenu(e: MouseEvent): void {
        const viewportDim = nodeViewportRef.value!.getBoundingClientRect();
        const mousePos = new Vec2(e.clientX - viewportDim.x, e.clientY - viewportDim.y);
        e.preventDefault();
        contextMenuPosition.value = mousePos;
    }

    function navToolSelected(newTool: NAV_TOOL_TYPE): void {
        const logicEditorStore = useLogicEditorStore();
        logicEditorStore.selectNavTool(newTool);
    }

    function selectNodesInBox(): void {
        visibleNodes.value.forEach(node => {
            const selectionBounds = selectionBoxRef.value!.getBoundingClientRect();
            const nodeBounds = node.domRef!.getBoundingClientRect();
            const overlapX = selectionBounds.right >= nodeBounds.left && nodeBounds.right >= selectionBounds.left;
            const overlapY = selectionBounds.bottom >= nodeBounds.top && nodeBounds.bottom >= selectionBounds.top;
            const isSelected = selectedNodes.value.find(n => n.nodeId == node.nodeId);

            if (overlapX && overlapY && !isSelected){
                selectedNodes.value.push(node);
            }
        });
    }

    function checkLoop(leftNode: Core.iEditorNode, rightNode: Core.iEditorNode): boolean {
        const nodeConnectionMap: NodeConnectionMap = new Map();
        const checkedNodes = new Set<symbol>();
        const connections = props.selectedAsset.connections;

        for (let i = 0; i < connections.length - 1; i++){
            const connection = connections[i];

            if (!connection.startNode) throw new Error('Existing node connection does not have start node');

            let connectionMap = nodeConnectionMap.get(connection.startNode.nodeId) ?? null;

            if (!connectionMap) {
                connectionMap = new Map();
                nodeConnectionMap.set(connection.startNode.nodeId, connectionMap);
            }

            connectionMap.set(connection.startSocketId!, connection);
        }

        checkedNodes.add(rightNode.nodeId);

        return _checkLoop({endNode: leftNode}, nodeConnectionMap, checkedNodes);
    }

    function _checkLoop(connection: {endNode: Core.iEditorNode | null}, nodeConnectionMap: NodeConnectionMap, checkedNodes: Set<symbol>): boolean {
        const curNode = connection.endNode!;
        const socketArr: {id: string}[] = [];
        let foundLoop = false;

        if (checkedNodes.has(curNode.nodeId)){
            return true;
        }

        checkedNodes.add(curNode.nodeId);

        curNode.outTriggers?.forEach(trigger => socketArr.push(trigger));
        curNode.outputs?.forEach(output => socketArr.push(output));

        for (let i = 0; !foundLoop && i < socketArr.length; i++){
            const socket = socketArr[i];
            const nodeConnections = nodeConnectionMap.get(curNode.nodeId);
            let nextConnection: Core.iNodeConnection | null = null;

            if (nodeConnections) {
                nextConnection = nodeConnections.get(socket.id) ?? null;
            }

            if (nextConnection){
                const checkedNodesCopy = new Set(checkedNodes);
                foundLoop ||= _checkLoop(nextConnection, nodeConnectionMap, checkedNodesCopy);
            }
        }

        return !!foundLoop;
    }

    return {
        currentSocketOver,
        selectionBox,
        selectionBoxRef,
        navToolSelected,
        contextMenuPosition,
    }
}
