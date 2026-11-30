package com.example.snapget.feature.message

import com.example.snapget.core.constants.MESSAGE_UNSEND_WINDOW_MINUTES
import com.example.snapget.core.network.dto.MessageDto
import java.text.Normalizer
import java.text.ParseException
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * Logic thuan cua man chat (2026-11-30) — tach khoi Compose de unit test duoc.
 */

/** ISO server ("2026-11-30T07:30:00.000Z") -> epoch millis (UTC); sai dinh dang -> null. */
internal fun isoToEpochMillis(iso: String?): Long? {
    if (iso == null || iso.length < 19) return null
    return try {
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .parse(iso.take(19))
            ?.time
    } catch (_: ParseException) {
        null
    }
}

/**
 * Tin con trong cua so thu hoi 5 phut? Dong ho may lech chi anh huong VIEC HIEN nut —
 * server moi la noi chan that (qua han -> 400 kem thong bao).
 */
internal fun isWithinUnsendWindow(sendTimeIso: String, nowMillis: Long): Boolean {
    val sent = isoToEpochMillis(sendTimeIso) ?: return false
    return nowMillis - sent <= MESSAGE_UNSEND_WINDOW_MINUTES * 60_000L
}

/** Hien nut "Unsend" cho tin nay khong: tin CUA MINH, chua thu hoi, con trong 5 phut. */
internal fun canUnsend(message: MessageDto, myUid: String?, nowMillis: Long): Boolean = myUid != null &&
    message.senderId == myUid &&
    !message.unsent &&
    isWithinUnsendWindow(message.sendTime, nowMillis)

/**
 * Chuan hoa TUNG KY TU de so khop khong phan biet hoa/thuong + dau tieng Viet, GIU NGUYEN do
 * dai (1 ky tu goc -> 1 ky tu) de vi tri khop tren chuoi chuan hoa dung cho chuoi goc.
 * Cung quy tac voi normalizeForSearch o server (bo dau, đ -> d, chu thuong).
 */
internal fun normalizeForMatch(text: String): String = buildString(text.length) {
    for (c in text) {
        val base = when (c) {
            'đ', 'Đ' -> 'd'
            else -> Normalizer.normalize(c.toString(), Normalizer.Form.NFD)
                .firstOrNull { Character.getType(it) != Character.NON_SPACING_MARK.toInt() } ?: c
        }
        append(base.lowercaseChar())
    }
}

/** Cac doan trong [text] khop [query] (khong phan biet hoa/thuong + dau) — de to dam ket qua tim kiem. */
internal fun matchRanges(text: String, query: String): List<IntRange> {
    val needle = normalizeForMatch(query.trim())
    if (needle.isEmpty()) return emptyList()
    val haystack = normalizeForMatch(text)
    val ranges = mutableListOf<IntRange>()
    var from = 0
    while (true) {
        val at = haystack.indexOf(needle, from)
        if (at < 0) break
        ranges += at until at + needle.length
        from = at + needle.length
    }
    return ranges
}
