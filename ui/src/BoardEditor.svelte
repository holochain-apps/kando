<script lang="ts">
    import { Group, LabelDef, type BoardProps, CategoryDef, UngroupedId, Board } from './board';
    import { getContext, onMount } from 'svelte';
  	import DragDropList, { VerticalDropZone, reorder, type DropEvent } from 'svelte-dnd-list';
    import ColorPicker from 'svelte-awesome-color-picker';
    import 'emoji-picker-element';
    import '@shoelace-style/shoelace/dist/components/dialog/dialog.js';
    import '@shoelace-style/shoelace/dist/components/button/button.js';
    import '@shoelace-style/shoelace/dist/components/input/input.js';
    import '@shoelace-style/shoelace/dist/components/checkbox/checkbox.js';
    import SvgIcon from "./SvgIcon.svelte"
    import { cloneDeep } from "lodash";
    import type { KanDoStore } from './stores/kando';
    import { encodeHashToBase64, type EntryHash } from '@holochain/client';
    import { COLUMN_STATUSES, STATUS_LABELS, defaultStatus, isColumnStatus } from './columnStatus';

    const { getStore } :any = getContext('store');

    const store:KanDoStore = getStore();
    $: uiProps = store.uiProps

    export let handleSave
    export let handleDelete = undefined
    export let canDelete = false
    export let cancelEdit

    let boardHash:EntryHash|undefined = undefined
    let text = ''
    let props:BoardProps = {bgUrl: "", attachments: []}
    let groups: Array<Group> = []
    let labelDefs: Array<LabelDef> = []
    let categoryDefs: Array<CategoryDef> = []
    let nameInput

    export const reset = () => {
      text = ''
      props = {bgUrl: "", attachments: []}
      groups = [] // new Group("Backlog"), new Group("Prioritized"), new Group("Doing"), new Group("Done")
      labelDefs = []
      categoryDefs = []
      nameInput.value = ""
      nameInput.focus()
    }

    export const initialFocus = () => {
      nameInput.focus()
    }

    export const  edit = async (hash: EntryHash)=> {
      boardHash = hash
      const board: Board | undefined = await store.boardList.getBoard(boardHash)
      if (board) {
          const state = board.state()
          text = state.name
          nameInput.value = text
          groups = cloneDeep(state.groups)
          labelDefs = cloneDeep(state.labelDefs)
          categoryDefs = cloneDeep(state.categoryDefs)
          props = state.props ? cloneDeep(state.props) : {bgUrl:""}
          // remove the ungrouped ID TODO find a better way.
          const index = groups.findIndex((g)=>g.id == UngroupedId)
          if (index != -1) {
              groups.splice(index,1)
          }
      } else {
          console.log("board not found:", boardHash)
      }

    }

    const addLabelDef = () => {
      labelDefs.push(new LabelDef(`🙂`, ``))
      labelDefs = labelDefs
    }
    const deleteLabelDef = (index) => () => {
      labelDefs.splice(index, 1)
      labelDefs = labelDefs
    }
    const addCategoryDef = () => {
      categoryDefs.push(new CategoryDef(``,"#e9d74b"))
      categoryDefs = categoryDefs
    }
    const deleteCategoryDef = (index) => () => {
      categoryDefs.splice(index, 1)
      categoryDefs = categoryDefs
    }
    const addGroup = () => {
      groups.push(new Group(`column ${groups.length+1}`))
      groups = groups
    }
    /** "" means the default for the column's place. The field is deleted, not set to undefined: Automerge refuses undefined. */
    const setGroupStatus = (index: number, value: string) => {
      if (isColumnStatus(value)) groups[index].status = value
      else delete groups[index].status
      groups = groups
    }
    const deleteGroup = (index) => () => {
      groups.splice(index, 1)
      groups = groups
    }
    onMount( async () => {
    })

    const onDropGroups = ({ detail: { from, to } }: CustomEvent<DropEvent>) => {
      if (!to || from === to || from.dropZoneID !== "groups") {
        return;
      }

      groups = reorder(groups, from.index, to.index);
    }
    const onDropLabelDefs = ({ detail: { from, to } }: CustomEvent<DropEvent>) => {
      if (!to || from === to || from.dropZoneID !== "labelDefs") {
        return;
      }

      labelDefs = reorder(labelDefs, from.index, to.index);
    }
    const onDropCategoryDefs = ({ detail: { from, to } }: CustomEvent<DropEvent>) => {
      if (!to || from === to || from.dropZoneID !== "categoryDefs") {
        return;
      }

      categoryDefs = reorder(categoryDefs, from.index, to.index);
    }
   let showEmojiPicker :number|undefined = undefined
   let emojiDialog,colorDialog
   let showColorPicker :number|undefined = undefined
   let hex
   $: valuesValid = text != ""
   let showArchived
   let saving = false
</script>

  <div class='board-editor'>
    <div class="edit-title setting">
      <div class="title-text">Title</div> <sl-input class='textarea' maxlength="60" bind:this={nameInput}  on:input={e=>text= e.target.value}></sl-input>
    </div>
    {#if boardHash}
    <div class="edit-groups unselectable setting">
      <div class="title-text">Columns</div>
      <DragDropList
        id="groups"
        type={VerticalDropZone}
	      itemSize={45}
        itemCount={groups.length}
        on:drop={onDropGroups}
        let:index
        itemClass="unselectable"
        >
        <div class="group">
          <div class="grip" ><SvgIcon icon=faGripVertical size=12px/></div>
          <sl-input class='textarea' value={groups[index].name} on:input={e=>groups[index].name = e.target.value}></sl-input>
          <select class="status" title="What this column means for each person's focus view"
            value={groups[index].status ?? ""}
            on:change={e=>setGroupStatus(index, e.currentTarget.value)}>
            <option value="">Auto: {STATUS_LABELS[defaultStatus(index, groups.length)]}</option>
            {#each COLUMN_STATUSES as st}
              <option value={st}>{STATUS_LABELS[st]}</option>
            {/each}
          </select>
          <sl-button size="small"  on:click={deleteGroup(index)}>
          <SvgIcon icon=faTrash size=12px/>
          </sl-button>
        </div>
      </DragDropList>

      <div class="add-item" on:click={() => addGroup()}>
        <SvgIcon icon=faPlus size=12px/>
        <span>Add Column</span>
      </div>
    </div>

    <div class="edit-label-defs unselectable setting">
      <div class="title-text">Labels</div>
      <DragDropList
        id="labelDefs"
        type={VerticalDropZone}
	      itemSize={45}
        itemCount={labelDefs.length}
        on:drop={onDropLabelDefs}
        let:index
        itemClass="unselectable"
        >
        <div class="label-def">
          <div class="grip" ><SvgIcon icon=faGripVertical size=12px/></div>
          <sl-button on:click={()=>{showEmojiPicker = index;emojiDialog.show()}} >
            <span style="font-size:180%">{labelDefs[index].emoji}</span>
          </sl-button>
          <sl-input class='textarea' value={labelDefs[index].toolTip} title="label name" placeholder="label name"
          on:input={e=>labelDefs[index].toolTip = e.target.value}> </sl-input>
          <sl-button size="small"  on:click={deleteLabelDef(index)} >
            <SvgIcon icon=faTrash size=12px/>
          </sl-button>
        </div>
      </DragDropList>
      <div class="add-item" on:click={() => addLabelDef()}>
        <SvgIcon icon=faPlus size=12px/>
        <span>Add Label</span>
      </div>
      <sl-dialog label="Choose Emoji" bind:this={emojiDialog}>
        <emoji-picker on:emoji-click={(e)=>  {
          labelDefs[showEmojiPicker].emoji = e.detail.unicode
          console.log(e.detail)
          showEmojiPicker = undefined
          emojiDialog.hide()
        }
        }></emoji-picker>
      </sl-dialog>
    </div>
    <div class="edit-category-defs unselectable setting">
      <div class="title-text">Categories</div>
      <sl-dialog label="Choose Color" bind:this={colorDialog}>

          <ColorPicker label=" " bind:hex
            isPopup={false}
            isOpen={true}
            isInput={false}
          />
          <div style="display: flex; flex-direction: row; justify-content:flex-end;">
            <div id="cancel-button" >
              <sl-button
                label="Cancel"
                on:click={() => colorDialog.hide()}
                style=" margin-right: 16px"
                >Cancel</sl-button>
            </div>
            <div id="save-button" >
              <sl-button 
                style=""
                on:click={() => {
                  categoryDefs[showColorPicker].color = hex
                  colorDialog.hide()
                }}
                variant=primary>Save</sl-button>
            </div>
          </div>
      </sl-dialog>

      <DragDropList
        id="categoryDefs"
        type={VerticalDropZone}
	      itemSize={45}
        itemCount={categoryDefs.length}
        on:drop={onDropCategoryDefs}
        let:index
        itemClass="unselectable"
        >
        <div class="category-def">
          <div class="grip" ><SvgIcon icon=faGripVertical size=12px/></div>
          <sl-button icon on:click={()=>{
            hex = categoryDefs[index].color
            showColorPicker = index;colorDialog.show()}} >
            <div style="width:30px;height:30px;font-size:180%;border-radius:50%;background-color:{categoryDefs[index].color}"></div>
          </sl-button>
          <sl-input class='textarea' style="margin-left:10px" value={categoryDefs[index].name} title="category name"
          on:input={e=>categoryDefs[index].name = e.target.value}></sl-input>
          <sl-button size="small" on:click={deleteCategoryDef(index)} >
            <SvgIcon icon=faTrash size=12px/>
          </sl-button>
        </div>
      </DragDropList> 
      <div class="add-item" on:click={() => addCategoryDef()}>
        <SvgIcon icon=faPlus size=12px/>
        <span>Add Category</span>
      </div>
    </div>
    <div class="edit-title setting">
      <div class="title-text">Background Image</div>
      <sl-input class='textarea' maxlength="255" value={props.bgUrl} on:input={e=>props.bgUrl = e.target.value} placeholder="Paste the URL of an image"/>
    </div>
    <div>
      <sl-checkbox bind:this={showArchived} checked={$uiProps.showArchived[encodeHashToBase64(boardHash)]}>Show Archived Cards</sl-checkbox>
    </div>
    {/if}
    <div class='controls'>
      {#if canDelete}
        <sl-button class="board-control" style="margin-right:10px; width:70px;"
        on:click={async ()=> {
          await store.boardList.deleteBoard(boardHash)
          store.setUIprops({showMenu:true, bgUrl:""})

          }
          }  variant="warning">
          Delete
        </sl-button>
      {/if}
      <sl-button on:click={cancelEdit} class="board-control">
        Cancel
      </sl-button>

      <sl-button class="board-control"
        variant="primary"
        disabled={!valuesValid || saving}
        color="white"
        style="margin-left:10px; width:70px;" on:click={async () => {
          saving = true
          await handleSave(text, groups, labelDefs, categoryDefs, props, showArchived? showArchived.checked:false)
          saving = false
          }} >
          
          {#if saving}
            <div class="spinning"><SvgIcon icon=faSpinner></SvgIcon></div>
          {:else}
            Save
          {/if}
        
      </sl-button>
    </div>
 </div>


   
 <style>
  .board-editor {
    display: flex;
    flex-basis: 270px;
    font-style: normal;
    font-weight: 600;
    flex-direction: column;
    justify-content: flex-start;
  }
  .textarea {
    width: 100%;
    padding: 5px;
    margin-right: 5px;
    font-weight: normal;
  }

  .setting {
    background-color: var(--kd-surface);
    margin-bottom: 15px;
    box-shadow: 0px 2px 3px color-mix(in srgb, var(--kd-shadow) 15%, transparent);
    font-size: 12px;
    line-height: 16px;
    color: var(--kd-text);
    border-radius: 5px;
    display:flex;
    flex-direction:column;
    padding: 10px;
    transition: all .25s ease;
    height: 0;
    height: auto;
  }

  .controls {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: flex-end;
    padding-left: 7px;
    padding-top: 10px;
  }
  .group {
    display: flex;
    flex-direction: row;
    align-items: center;
  }
  .group sl-input {
    flex: 1 1 auto;
    min-width: 0;
  }
  .group .status {
    flex: 0 0 auto;
    margin: 0 6px;
    height: 32px;
    border: 1px solid var(--kd-border);
    border-radius: 4px;
    background: var(--kd-surface);
    font-size: 13px;
  }
  .label-def, .category-def {
    display: flex;
    flex-direction: row;
    align-items: center;
  }

  .board-control {
    margin-right: 10px;
  }

  .grip {
    margin-right:10px;
    cursor: pointer;
  }
  .title-text {
    display: flex;
    flex-direction: row;
    align-items: center;
    font-weight: normal;
    font-weight: bold;
    font-size: 18px;
    margin-bottom: 10px;
    color: var(--kd-text-muted);
  }
  .unselectable {
    -webkit-touch-callout: none;
    -webkit-user-select: none;
    -khtml-user-select: none;
    -moz-user-select: none;
    -ms-user-select: none;
    user-select: none;
  }
  .add-item {
    background-color: var(--kd-surface);
    margin: 0px 10px 10px 10px;
    box-shadow: 0px 4px 8px color-mix(in srgb, var(--kd-shadow) 25%, transparent);
    border-top: 1px solid var(--kd-border);
    font-size: 16px;
    line-height: 16px;
    color: var(--kd-text-muted);
    border-radius: 5px;
    display:flex;
    flex-direction: row;
    justify-content: center;
    align-items: center;
    padding: 10px;
    transition: all .25s ease;
    height: 0;
    height: auto;
    margin-top: 10px;
  }

  .add-item span {
    display: block;
    margin-left: 5px;
    color: var(--kd-text-muted);
  }
.modal {
  background-color: var(--light-text-color);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 1rem;
  box-shadow: 0 2px 4px color-mix(in srgb, var(--kd-shadow) 10%, transparent);
}
</style>
