package com.example.snapget.core.network.api

import com.example.snapget.core.network.ApiResponse
import com.example.snapget.core.network.PaginatedData
import com.example.snapget.core.network.dto.AddGroupMembersRequest
import com.example.snapget.core.network.dto.ChatGroupDetailDto
import com.example.snapget.core.network.dto.ChatGroupDto
import com.example.snapget.core.network.dto.ChatPrefsDto
import com.example.snapget.core.network.dto.ConversationMediaDto
import com.example.snapget.core.network.dto.ConversationSummaryDto
import com.example.snapget.core.network.dto.CreateGroupRequest
import com.example.snapget.core.network.dto.MessageChangesDto
import com.example.snapget.core.network.dto.MessageDto
import com.example.snapget.core.network.dto.MessageSearchHitDto
import com.example.snapget.core.network.dto.MuteGroupRequest
import com.example.snapget.core.network.dto.PinConversationRequest
import com.example.snapget.core.network.dto.PinnedListDto
import com.example.snapget.core.network.dto.ReactMessageRequest
import com.example.snapget.core.network.dto.SendMessageRequest
import com.example.snapget.core.network.dto.UpdateGroupRequest
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** Endpoint /messages cua server NestJS (chi nhan tin duoc voi ban be). */
interface MessageApi {

    /** Gui tin — 1-1 server push FCM cho nguoi nhan. */
    @POST("messages")
    suspend fun send(@Body body: SendMessageRequest): ApiResponse<MessageDto>

    /** Danh sach hoi thoai 1-1 (tin moi nhat voi tung nguoi, moi nhat truoc). */
    @GET("messages/conversations")
    suspend fun getConversations(): ApiResponse<List<ConversationSummaryDto>>

    /** Thread 1-1: page 1 = doan MOI nhat, items van theo thu tu cu -> moi. */
    @GET("messages/with/{friendUid}")
    suspend fun getThread(
        @Path("friendUid") friendUid: String,
        @Query("page") page: Int = 1,
        @Query("limit") limit: Int = 50,
    ): ApiResponse<PaginatedData<MessageDto>>

    /**
     * (2026-12-01) Poll DELTA 1-1: chi tin moi / vua sua sau [since] (cursor lan truoc).
     * Thay cho poll lai ca trang [getThread] — server chi doc vai doc vua doi.
     */
    @GET("messages/with/{friendUid}/changes")
    suspend fun getThreadChanges(
        @Path("friendUid") friendUid: String,
        @Query("since") since: String,
    ): ApiResponse<MessageChangesDto>

    /** (2026-12-01) Poll DELTA thread nhom (member-only). */
    @GET("messages/groups/{groupId}/changes")
    suspend fun getGroupThreadChanges(
        @Path("groupId") groupId: String,
        @Query("since") since: String,
    ): ApiResponse<MessageChangesDto>

    /** Danh dau da xem (chi nguoi nhan goi duoc). */
    @PATCH("messages/{id}/seen")
    suspend fun markSeen(@Path("id") messageId: String): ApiResponse<Map<String, String>>

    /** Tha reaction len tin nhan (nguoi trong hoi thoai; tha lai cung emoji = go). */
    @POST("messages/{id}/reactions")
    suspend fun react(
        @Path("id") messageId: String,
        @Body body: ReactMessageRequest,
    ): ApiResponse<MessageDto>

    /** Tao nhom chat (<=20 thanh vien, nguoi tao tu vao nhom). */
    @POST("messages/groups")
    suspend fun createGroup(@Body body: CreateGroupRequest): ApiResponse<ChatGroupDto>

    /** Danh sach nhom chat cua minh. */
    @GET("messages/groups")
    suspend fun listGroups(): ApiResponse<List<ChatGroupDto>>

    /** Thread nhom (member-only): page 1 = doan MOI nhat, items cu -> moi. */
    @GET("messages/groups/{groupId}")
    suspend fun getGroupThread(
        @Path("groupId") groupId: String,
        @Query("page") page: Int = 1,
        @Query("limit") limit: Int = 50,
    ): ApiResponse<PaginatedData<MessageDto>>

    /** Chi tiet nhom + ho so thanh vien (member-only). */
    @GET("messages/groups/{groupId}/detail")
    suspend fun getGroupDetail(@Path("groupId") groupId: String): ApiResponse<ChatGroupDetailDto>

    /** Doi ten / anh dai dien nhom (moi thanh vien deu doi duoc). */
    @PATCH("messages/groups/{groupId}")
    suspend fun updateGroup(
        @Path("groupId") groupId: String,
        @Body body: UpdateGroupRequest,
    ): ApiResponse<ChatGroupDto>

    /** Them thanh vien vao nhom (chi them duoc BAN BE cua minh — server enforce). */
    @POST("messages/groups/{groupId}/members")
    suspend fun addGroupMembers(
        @Path("groupId") groupId: String,
        @Body body: AddGroupMembersRequest,
    ): ApiResponse<ChatGroupDto>

    /** Xoa thanh vien khoi nhom (chi nguoi tao nhom lam duoc). */
    @DELETE("messages/groups/{groupId}/members/{memberUid}")
    suspend fun removeGroupMember(
        @Path("groupId") groupId: String,
        @Path("memberUid") memberUid: String,
    ): ApiResponse<ChatGroupDto>

    /** Roi nhom (nguoi cuoi cung roi -> server xoa nhom). */
    @POST("messages/groups/{groupId}/leave")
    suspend fun leaveGroup(@Path("groupId") groupId: String): ApiResponse<Map<String, String>>

    /** Bat/tat thong bao nhom cho rieng minh (mutedBy). */
    @PATCH("messages/groups/{groupId}/mute")
    suspend fun muteGroup(
        @Path("groupId") groupId: String,
        @Body body: MuteGroupRequest,
    ): ApiResponse<ChatGroupDto>

    // ==== (2026-11-30) ====

    /** Thu hoi tin cua minh trong 5 phut (moi nguoi thay "Message unsent"). */
    @POST("messages/{id}/unsend")
    suspend fun unsend(@Path("id") messageId: String): ApiResponse<MessageDto>

    /** Hoi thoai ghim + nguoi da tat thong bao 1-1. */
    @GET("messages/prefs")
    suspend fun getPrefs(): ApiResponse<ChatPrefsDto>

    /** Ghim / bo ghim hoi thoai (toi da 4 — server bao loi neu vuot). */
    @POST("messages/prefs/pins")
    suspend fun setPinned(@Body body: PinConversationRequest): ApiResponse<PinnedListDto>

    /** Tim tin chu trong chat 1-1 (khong phan biet hoa/thuong, dau). */
    @GET("messages/with/{friendUid}/search")
    suspend fun searchThread(
        @Path("friendUid") friendUid: String,
        @Query("q") query: String,
    ): ApiResponse<List<MessageSearchHitDto>>

    /** Anh/video trong chat 1-1. */
    @GET("messages/with/{friendUid}/media")
    suspend fun threadMedia(@Path("friendUid") friendUid: String): ApiResponse<List<ConversationMediaDto>>

    /** Xoa lich su chat 1-1 PHIA MINH. */
    @POST("messages/with/{friendUid}/clear")
    suspend fun clearThread(@Path("friendUid") friendUid: String): ApiResponse<Map<String, String>>

    /** Bat/tat thong bao chat 1-1 cho rieng minh. */
    @PATCH("messages/with/{friendUid}/mute")
    suspend fun muteThread(
        @Path("friendUid") friendUid: String,
        @Body body: MuteGroupRequest,
    ): ApiResponse<Map<String, Any>>

    /** Tim tin chu trong nhom. */
    @GET("messages/groups/{groupId}/search")
    suspend fun searchGroup(
        @Path("groupId") groupId: String,
        @Query("q") query: String,
    ): ApiResponse<List<MessageSearchHitDto>>

    /** Anh/video trong nhom. */
    @GET("messages/groups/{groupId}/media")
    suspend fun groupMedia(@Path("groupId") groupId: String): ApiResponse<List<ConversationMediaDto>>

    /** Xoa lich su nhom PHIA MINH. */
    @POST("messages/groups/{groupId}/clear")
    suspend fun clearGroup(@Path("groupId") groupId: String): ApiResponse<Map<String, String>>

    /** Xoa nhom + toan bo tin nhan (chi nguoi lap nhom). */
    @DELETE("messages/groups/{groupId}")
    suspend fun deleteGroup(@Path("groupId") groupId: String): ApiResponse<Map<String, String>>
}
