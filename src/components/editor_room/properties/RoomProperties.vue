<script setup lang="ts">
import Checkbox from '@/components/common/Checkbox.vue';
import ColorPicker from '@/components/common/ColorPicker.vue';

import { ref, onMounted, watch, computed } from 'vue';
import { useGameDataStore } from '@/stores/GameData';
import { useI18nStore } from '@/stores/I18n';
import type Core from '@/core';

const gameDataStore = useGameDataStore();
const { t } = useI18nStore();

const props = defineProps<{
    room: Core.Room;
}>();

const emit = defineEmits<{
    roomPropSet: [Partial<Core.Room>],
    roomBgChanged: [Partial<Core.Room>],
    roomBgChangeEnd: [Partial<Core.Room>],
}>();

const changeingBG = ref<boolean>(false);
const bgColorBtn = ref<HTMLElement>();
const isStartingRoom = computed(()=>gameDataStore.getStartRoom == props.room.id);

watch(()=>props.room.bgColor, (newColor: Core.Draw.Color)=>{
    setColorBtn(newColor);
}, {immediate: true});

onMounted(()=>{
    setColorBtn(props.room.bgColor);
});

function setRoomProp(propObj: Partial<Core.Room>): void {
    emit('roomPropSet', propObj);
}

function setColorBtn(newColor: Core.Draw.Color){
    if (bgColorBtn.value){
        bgColorBtn.value.style.background = newColor.toHex();
    }
}

function closeRoomBGColorEditor(): void {
    changeingBG.value = false;
}
</script>

<template>
    <div class="propContents">
        <div class="heading">{{ t('room_editor.room_properties_heading') }}</div>
        <div class="control">
            <label for="roomBGColor">{{ t('room_editor.bg_color') }}:</label>
            <button id="roomBGColor" class="changeBgBtn" ref="bgColorBtn" v-tooltip="t('room_editor.tt_room_background')"
                @click="changeingBG = true">
                <div v-if="changeingBG" ref="bgColorEditor" class="bgColorEditor">
                    <svg width="50" height="25" class="arrow">
                        <path d="M0 25 L25 0 L50 25"/>
                    </svg>
                    <div class="contents" v-click-outside.lazy="closeRoomBGColorEditor">
                        <ColorPicker
                            :color="props.room.bgColor"
                            :width="150"
                            @change="emit('roomBgChanged', {bgColor: $event})"
                            @changeEnd="emit('roomBgChangeEnd', {bgColor: $event})"/>
                    </div>
                </div>
            </button>
        </div>
        <div class="control">
            <label for="roomPersist">{{ t('room_editor.persist') }}:</label>
            <Checkbox id="roomPersist" class="custom-checkbox" :value="room.persist" v-tooltip="t('room_editor.tt_room_persist')"
                @change="setRoomProp({persist: !!$event})"/>
        </div>
        <div class="control">
            <label for="roomUseGrav">{{ t('room_editor.enable_gravity') }}:</label>
            <Checkbox id="roomUseGrav" class="custom-checkbox" :value="room.useGravity" v-tooltip="t('room_editor.tt_room_use_gravity')"
                @change="setRoomProp({useGravity: !!$event})"/>
        </div>
        <div v-show="room.useGravity" class="control">
            <label for="roomGrav">{{ t('room_editor.gravity') }}:</label>
            <input id="roomGrav" type="number" step="any" :value="room.gravity" v-tooltip="t('room_editor.tt_room_gravity')"
                @change="setRoomProp({gravity: parseFloat(($event.target as HTMLInputElement).value)})" v-input-active/>
        </div>
        <div class="control">
            <label for="roomSetStart">{{ t('room_editor.set_start_room') }}:</label>
            <input id="roomSetStart" type="button" :value="isStartingRoom ? '✔' : t('room_editor.set')" v-tooltip="t('room_editor.tt_room_starting_room')"
                @click="gameDataStore.setStartRoomId(room.id)" />
        </div>
    </div>
</template>

<style scoped>
@import '@/components/common/formStyles.css';

.bgColorEditor{
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: center;
    right: 10px;
}

.bgColorEditor > .arrow{
    align-self: flex-end;
    margin-bottom: -2px;
    z-index: 4;
}

.bgColorEditor > .arrow > path{
    fill: var(--heading);
    stroke: var(--border);
    stroke-width: 2px;
}

.bgColorEditor > .contents{
    display: flex;
    flex-direction: column;
    align-items: center;
    background: var(--heading);
    width: 100%;
    flex-grow: 1;
    border: 2px solid var(--border);
    border-radius: 10px;
    padding: 10px;
    z-index: 3;
}
</style>
